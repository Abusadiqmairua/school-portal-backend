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
          'SELECT 1 FROM teacher_assignments WHERE teacher_id=$1 AND class_id=$2 AND subject_id=$3 AND school_id=$4',
          [req.user.id, class_id, subject_id, req.user.school_id]);
        if (!a.rowCount) return 'You are not assigned to this class and subject';
      }
    }
    return null;
  }

  // ----- assignments -----
  app.get('/api/assignments', ...staff, wrap(async (req, res) => {
    const p = [req.user.school_id];
    let w = 'a.school_id=$1';
    if (req.user.role === 'teacher') { p.push(req.user.id); w += ' AND a.teacher_id=$2'; }
    const r = await pool.query(
      `SELECT a.id, a.teacher_id, u.full_name AS teacher_name, a.class_id, c.name AS class_name, c.stream,
              a.subject_id, b.name AS subject_name
       FROM teacher_assignments a
       JOIN users u ON u.id=a.teacher_id
       JOIN classes c ON c.id=a.class_id
       JOIN subjects b ON b.id=a.subject_id
       WHERE ${w} ORDER BY u.full_name, c.name, b.name`, p);
    res.json(r.rows);
  }));

  app.post('/api/assignments', ...admin, wrap(async (req, res) => {
    const { teacher_id, class_id, subject_id } = req.body;
    if (!isId(teacher_id) || !isId(class_id) || !isId(subject_id)) return res.status(400).json({ error: 'Pick teacher, class and subject' });
    const s = req.user.school_id;
    const ok = await pool.query(
      `SELECT (SELECT count(*) FROM users WHERE id=$1 AND school_id=$4 AND role='teacher') t,
              (SELECT count(*) FROM classes WHERE id=$2 AND school_id=$4) c,
              (SELECT count(*) FROM subjects WHERE id=$3 AND school_id=$4) s`,
      [teacher_id, class_id, subject_id, s]);
    const x = ok.rows[0];
    if (!(x.t > 0 && x.c > 0 && x.s > 0)) return res.status(400).json({ error: 'Bad request' });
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
    const st = await pool.query(
      `SELECT s.id AS student_id, s.admission_no, s.full_name, sc.ca, sc.exam
       FROM students s
       LEFT JOIN scores sc ON sc.student_id=s.id AND sc.subject_id=$2 AND sc.term_id=$3
       WHERE s.school_id=$4 AND s.class_id=$1 AND s.is_active=true
       ORDER BY s.full_name`, [class_id, subject_id, term_id, s]);
    const g = await pool.query(
      'SELECT grade,min_score,max_score,remark FROM grading_scales WHERE school_id=$1 ORDER BY min_score DESC', [s]);
    res.json({ students: st.rows, grading: g.rows });
  }));

  app.post('/api/scores', ...staff, wrap(async (req, res) => {
    const { class_id, subject_id, term_id } = req.body;
    const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
    const bad = await canEnter(req, class_id, subject_id, term_id);
    if (bad) return res.status(403).json({ error: bad });
    if (!rows.length || rows.length > 300) return res.status(400).json({ error: 'No scores to save' });

    const s = req.user.school_id;
    const valid = await pool.query('SELECT id FROM students WHERE school_id=$1 AND class_id=$2', [s, class_id]);
    const ok = new Set(valid.rows.map((r) => r.id));
    const sid = [], ca = [], ex = [];
    for (const r of rows) {
      if (!r || !ok.has(r.student_id)) continue;
      if (blank(r.ca) && blank(r.exam)) continue;
      const c = blank(r.ca) ? 0 : Number(r.ca);
      const e = blank(r.exam) ? 0 : Number(r.exam);
      if (isNaN(c) || c < 0 || c > 40) return res.status(400).json({ error: 'CA must be between 0 and 40' });
      if (isNaN(e) || e < 0 || e > 60) return res.status(400).json({ error: 'Exam must be between 0 and 60' });
      sid.push(r.student_id); ca.push(c); ex.push(e);
    }
    if (!sid.length) return res.status(400).json({ error: 'Enter at least one score' });
    await pool.query(
      `INSERT INTO scores (school_id,student_id,subject_id,term_id,ca,exam,entered_by)
       SELECT $1, x.sid, $2, $3, x.ca, x.ex, $4
       FROM unnest($5::uuid[], $6::numeric[], $7::numeric[]) AS x(sid,ca,ex)
       ON CONFLICT (student_id,subject_id,term_id)
       DO UPDATE SET ca=EXCLUDED.ca, exam=EXCLUDED.exam, entered_by=EXCLUDED.entered_by`,
      [s, subject_id, term_id, req.user.id, sid, ca, ex]);
    res.json({ saved: sid.length });
  }));
};
