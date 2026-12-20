module.exports = (app, pool, auth, only, wrap) => {
  const admin = [auth, only('school_admin')];
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  const clean = (v, max) => {
    if (v == null) return null;
    v = String(v).trim();
    return v === '' ? null : v.slice(0, max || 100);
  };
  const r1 = (n) => Math.round(n * 10) / 10;
  const MEM = `(SELECT s2.id FROM students s2
     LEFT JOIN enrollments e ON e.student_id=s2.id AND e.session_id=$3
     WHERE s2.school_id=$1 AND COALESCE(e.class_id,s2.class_id)=$2 AND (s2.is_active=true OR e.id IS NOT NULL))`;

  // When scoring is unrestricted, teachers see every class and subject on the Enter scores page
  app.get('/api/assignments', auth, async (req, res, next) => {
    try {
      if (req.user.role !== 'teacher' || !String(req.headers.referer || '').includes('/scores.html')) return next();
      const s = req.user.school_id;
      const f = await pool.query('SELECT restrict_scores FROM schools WHERE id=$1', [s]);
      if (!f.rows[0] || f.rows[0].restrict_scores) return next();
      const r = await pool.query(
        `SELECT c.id AS class_id, c.name AS class_name, c.stream, b.id AS subject_id, b.name AS subject_name
         FROM classes c JOIN subjects b ON b.school_id=c.school_id
           AND (b.section_id IS NULL OR c.section_id IS NULL OR b.section_id=c.section_id)
         WHERE c.school_id=$1 ORDER BY c.name, c.stream, b.name`, [s]);
      res.json(r.rows.map((x) => Object.assign({ id: x.class_id + x.subject_id, teacher_id: req.user.id, teacher_name: req.user.name }, x)));
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Server error' });
    }
  });

  app.get('/api/school/scoring', ...admin, wrap(async (req, res) => {
    const r = await pool.query('SELECT restrict_scores FROM schools WHERE id=$1', [req.user.school_id]);
    res.json({ restrict_scores: r.rows[0].restrict_scores });
  }));
  app.put('/api/school/scoring', ...admin, wrap(async (req, res) => {
    await pool.query('UPDATE schools SET restrict_scores=$1 WHERE id=$2', [!!req.body.restrict_scores, req.user.school_id]);
    res.json({ ok: true });
  }));

  // ----- grading scale -----
  app.get('/api/grading', ...admin, wrap(async (req, res) => {
    const r = await pool.query(
      'SELECT grade,min_score,max_score,remark FROM grading_scales WHERE school_id=$1 ORDER BY min_score DESC', [req.user.school_id]);
    res.json(r.rows);
  }));

  app.put('/api/grading', ...admin, wrap(async (req, res) => {
    const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
    if (rows.length < 2 || rows.length > 10) return res.status(400).json({ error: 'Use between 2 and 10 grades' });
    const g = rows.map((r) => ({
      grade: String(r.grade || '').trim().toUpperCase().slice(0, 3),
      min: Number(r.min_score), max: Number(r.max_score), remark: clean(r.remark, 30),
    }));
    const seen = new Set();
    for (const x of g) {
      if (!x.grade) return res.status(400).json({ error: 'Every row needs a grade letter' });
      if (seen.has(x.grade)) return res.status(400).json({ error: 'Grade ' + x.grade + ' is used twice' });
      seen.add(x.grade);
      if (![x.min, x.max].every((v) => Number.isInteger(v) && v >= 0 && v <= 100) || x.min > x.max)
        return res.status(400).json({ error: 'Check the scores for grade ' + x.grade + ' (whole numbers from 0 to 100)' });
    }
    g.sort((a, b) => a.min - b.min);
    if (g[0].min !== 0) return res.status(400).json({ error: 'The lowest grade must start at 0' });
    if (g[g.length - 1].max !== 100) return res.status(400).json({ error: 'The highest grade must end at 100' });
    for (let i = 1; i < g.length; i++)
      if (g[i].min !== g[i - 1].max + 1)
        return res.status(400).json({ error: 'Ranges must follow each other with no gap or overlap (check ' + g[i - 1].grade + ' and ' + g[i].grade + ')' });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM grading_scales WHERE school_id=$1', [req.user.school_id]);
      for (const x of g)
        await client.query('INSERT INTO grading_scales (school_id,grade,min_score,max_score,remark) VALUES ($1,$2,$3,$4,$5)',
          [req.user.school_id, x.grade, x.min, x.max, x.remark]);
      await client.query('COMMIT');
      res.json({ ok: true });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }));

  // ----- result summary -----
  app.get('/api/results/summary', ...admin, wrap(async (req, res) => {
    const { class_id, term_id } = req.query;
    if (!isId(class_id) || !isId(term_id)) return res.status(400).json({ error: 'Select class and term' });
    const s = req.user.school_id;
    const [t, c] = await Promise.all([
      pool.query('SELECT t.name,t.session_id,se.name AS session_name FROM terms t JOIN sessions se ON se.id=t.session_id WHERE t.id=$1 AND t.school_id=$2', [term_id, s]),
      pool.query('SELECT name,stream FROM classes WHERE id=$1 AND school_id=$2', [class_id, s]),
    ]);
    if (!t.rowCount || !c.rowCount) return res.status(404).json({ error: 'Class or term not found' });
    const sid = t.rows[0].session_id;
    const [stu, sco, grd] = await Promise.all([
      pool.query(`SELECT id,full_name FROM students WHERE id IN ${MEM} ORDER BY full_name`, [s, class_id, sid]),
      pool.query(
        `SELECT sc.student_id,sc.subject_id,sc.ca,sc.exam,b.name AS subject_name
         FROM scores sc JOIN subjects b ON b.id=sc.subject_id
         WHERE sc.school_id=$1 AND sc.term_id=$4 AND sc.student_id IN ${MEM}`, [s, class_id, sid, term_id]),
      pool.query('SELECT grade,min_score,max_score FROM grading_scales WHERE school_id=$1 ORDER BY min_score DESC', [s]),
    ]);
    const gr = grd.rows;
    const passMin = gr.length > 1 ? gr[gr.length - 2].min_score : 0;
    const gradeOf = (x) => { const v = Math.round(x); const q = gr.find((z) => v >= z.min_score && v <= z.max_score); return q ? q.grade : '-'; };

    const by = {}, subj = {};
    sco.rows.forEach((r) => {
      const tot = Number(r.ca) + Number(r.exam);
      (by[r.student_id] = by[r.student_id] || []).push(tot);
      (subj[r.subject_id] = subj[r.subject_id] || { name: r.subject_name, v: [] }).v.push(tot);
    });
    const list = stu.rows.map((x) => {
      const v = by[x.id] || [];
      const total = v.reduce((a, b) => a + b, 0);
      return { name: x.full_name, n: v.length, avg: v.length ? total / v.length : null };
    });
    const have = list.filter((x) => x.n).sort((a, b) => b.avg - a.avg);
    const mean = have.length ? have.reduce((a, b) => a + b.avg, 0) / have.length : null;
    const pick = (x) => ({ name: x.name, avg: r1(x.avg), grade: gradeOf(x.avg) });

    res.json({
      cls: c.rows[0], term: { name: t.rows[0].name, session_name: t.rows[0].session_name },
      students: stu.rows.length, scored: have.length, pass_mark: passMin,
      avg: mean == null ? null : r1(mean),
      pass_rate: have.length ? Math.round(have.filter((x) => x.avg >= passMin).length / have.length * 100) : null,
      highest: have.length ? pick(have[0]) : null,
      lowest: have.length ? pick(have[have.length - 1]) : null,
      distribution: gr.map((z) => ({ grade: z.grade, from: z.min_score, to: z.max_score, count: have.filter((x) => gradeOf(x.avg) === z.grade).length })),
      top: have.slice(0, 5).map(pick),
      bottom: have.length > 5 ? have.slice(-5).reverse().map(pick) : [],
      subjects: Object.values(subj).map((x) => ({
        name: x.name, count: x.v.length,
        avg: r1(x.v.reduce((a, b) => a + b, 0) / x.v.length),
        high: Math.max.apply(null, x.v), low: Math.min.apply(null, x.v),
        pass_rate: Math.round(x.v.filter((q) => q >= passMin).length / x.v.length * 100),
      })).sort((a, b) => a.name.localeCompare(b.name)),
    });
  }));
};
