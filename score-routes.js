const { getAssessments, valuesOf } = require('./assess-lib');

module.exports = (app, pool, auth, only, wrap) => {
  const admin = [auth, only('school_admin')];
  const staff = [auth, only('school_admin', 'teacher')];
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  const blank = (v) => v === undefined || v === null || String(v).trim() === '';

  async function ownsAll(school, class_id, subject_id, term_id) {
    if (!isId(class_id) || !isId(subject_id) || !isId(term_id)) return false;
    const r = await pool.query(
      `SELECT (SELECT count(*) FROM classes WHERE id=$1 AND school_id=$4) c,
              (SELECT count(*) FROM subjects WHERE id=$2 AND school_id=$4) s,
              (SELECT count(*) FROM terms WHERE id=$3 AND school_id=$4) t`,
      [class_id, subject_id, term_id, school]);
    const x = r.rows[0];
    return x.c > 0 && x.s > 0 && x.t > 0;
  }
  async function canEnter(req, class_id, subject_id, term_id) {
    if (!(await ownsAll(req.user.school_id, class_id, subject_id, term_id))) return 'Bad request';
    if (req.user.role === 'teacher') {
      const f = await pool.query('SELECT restrict_scores FROM schools WHERE id=$1', [req.user.school_id]);
      if (f.rows[0] && f.rows[0].restrict_scores) {
        const a = await pool.query(
          'SELECT 1 FROM teacher_assignments WHERE teacher_id=$1 AND class_id=$2 AND (subject_id=$3 OR subject_id IS NULL) AND school_id=$4',
          [req.user.id, class_id, subject_id, req.user.school_id]);
        if (!a.rowCount) return 'You are not assigned to this class and subject';
      }
    }
    return null;
  }

  // ----- assignments (a subject, or the whole class) -----
  app.get('/api/assignments', ...staff, wrap(async (req, res) => {
    const p = [req.user.school_id];
    let w = 'a.school_id=$1';
    if (req.user.role === 'teacher') { p.push(req.user.id); w += ' AND a.teacher_id=$2'; }
    const r = await pool.query(
      `SELECT a.id, a.teacher_id, u.full_name AS teacher_name, a.class_id, c.name AS class_name, c.stream,
              a.subject_id, COALESCE(b.name,'All subjects (whole class)') AS subject_name
       FROM teacher_assignments a
       JOIN users u ON u.id=a.teacher_id
       JOIN classes c ON c.id=a.class_id
       LEFT JOIN subjects b ON b.id=a.subject_id
       WHERE ${w} ORDER BY u.full_name, c.name, b.name NULLS FIRST`, p);
    res.json(r.rows);
  }));

  app.post('/api/assignments', ...admin, wrap(async (req, res) => {
    const { teacher_id, class_id } = req.body;
    const whole = req.body.subject_id === 'all';
    const subject_id = whole ? null : req.body.subject_id;
    if (!isId(teacher_id) || !isId(class_id) || (!whole && !isId(subject_id)))
      return res.status(400).json({ error: 'Pick teacher, class and subject' });
    const s = req.user.school_id;
    const ok = await pool.query(
      `SELECT (SELECT count(*) FROM users WHERE id=$1 AND school_id=$4 AND role='teacher') t,
              (SELECT count(*) FROM classes WHERE id=$2 AND school_id=$4) c,
              (SELECT count(*) FROM subjects WHERE id=$3::uuid AND school_id=$4) s`,
      [teacher_id, class_id, subject_id, s]);
    const x = ok.rows[0];
    if (!(x.t > 0 && x.c > 0 && (whole || x.s > 0))) return res.status(400).json({ error: 'Bad request' });
    await pool.query(
      'INSERT INTO teacher_assignments (school_id,teacher_id,class_id,subject_id) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
      [s, teacher_id, class_id, subject_id]);
    res.json({ ok: true });
  }));

  app.delete('/api/assignments/:id', ...admin, wrap(async (req, res) => {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    await pool.query('DELETE FROM teacher_assignments WHERE id=$1 AND school_id=$2', [req.params.id, req.user.school_id]);
    res.json({ ok: true });
  }));

  // ----- scores -----
  app.get('/api/scores', ...staff, wrap(async (req, res) => {
    const { class_id, subject_id, term_id } = req.query;
    const bad = await canEnter(req, class_id, subject_id, term_id);
    if (bad) return res.status(403).json({ error: bad });
    const s = req.user.school_id;
    const A = await getAssessments(pool, s);
    const st = await pool.query(
      `SELECT s.id AS student_id, s.admission_no, s.full_name, sc.ca, sc.exam, sc.parts
       FROM students s
       LEFT JOIN scores sc ON sc.student_id=s.id AND sc.subject_id=$2 AND sc.term_id=$3
       WHERE s.school_id=$4 AND s.class_id=$1 AND s.is_active=true
       ORDER BY s.full_name`, [class_id, subject_id, term_id, s]);
    const g = await pool.query(
      'SELECT grade,min_score,max_score,remark FROM grading_scales WHERE school_id=$1 ORDER BY min_score DESC', [s]);
    res.json({
      students: st.rows.map((r) => ({
        student_id: r.student_id, admission_no: r.admission_no, full_name: r.full_name,
        vals: r.ca != null || r.exam != null || r.parts ? valuesOf(r, A) : {},
      })),
      grading: g.rows,
      assessments: A,
    });
  }));

  app.post('/api/scores', ...staff, wrap(async (req, res) => {
    const { class_id, subject_id, term_id } = req.body;
    const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
    const bad = await canEnter(req, class_id, subject_id, term_id);
    if (bad) return res.status(403).json({ error: bad });
    if (!rows.length || rows.length > 300) return res.status(400).json({ error: 'No scores to save' });

    const s = req.user.school_id;
    const A = await getAssessments(pool, s);
    const valid = await pool.query('SELECT id FROM students WHERE school_id=$1 AND class_id=$2', [s, class_id]);
    const ok = new Set(valid.rows.map((r) => r.id));
    const sid = [], cas = [], exs = [], ps = [];
    for (const r of rows) {
      if (!r || !ok.has(r.student_id)) continue;
      const v = r.vals && typeof r.vals === 'object' ? r.vals : {};
      if (A.every((a) => blank(v[a.id]))) continue;
      let ca = 0, ex = 0;
      const parts = {};
      for (const a of A) {
        const x = blank(v[a.id]) ? 0 : Number(v[a.id]);
        if (isNaN(x) || x < 0 || x > a.max_score)
          return res.status(400).json({ error: a.name + ' must be between 0 and ' + a.max_score });
        parts[a.id] = x;
        if (a.kind === 'exam') ex += x; else ca += x;
      }
      sid.push(r.student_id); cas.push(ca); exs.push(ex); ps.push(JSON.stringify(parts));
    }
    if (!sid.length) return res.status(400).json({ error: 'Enter at least one score' });
    await pool.query(
      `INSERT INTO scores (school_id,student_id,subject_id,term_id,ca,exam,entered_by,parts)
       SELECT $1, x.sid, $2, $3, x.ca, x.ex, $4, x.p::jsonb
       FROM unnest($5::uuid[], $6::numeric[], $7::numeric[], $8::text[]) AS x(sid,ca,ex,p)
       ON CONFLICT (student_id,subject_id,term_id)
       DO UPDATE SET ca=EXCLUDED.ca, exam=EXCLUDED.exam, entered_by=EXCLUDED.entered_by, parts=EXCLUDED.parts`,
      [s, subject_id, term_id, req.user.id, sid, cas, exs, ps]);
    res.json({ saved: sid.length });
  }));
};
