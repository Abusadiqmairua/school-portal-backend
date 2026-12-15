module.exports = (app, pool, auth, only, wrap) => {
  const admin = [auth, only('school_admin')];
  const clean = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim());
  const classOk = async (id, school) => {
    if (!id) return true;
    const r = await pool.query('SELECT 1 FROM classes WHERE id=$1 AND school_id=$2', [id, school]);
    return r.rowCount > 0;
  };
  const fail = (e, res) => {
    if (e.code === '23505') return res.status(400).json({ error: 'Admission number already exists' });
    if (e.code === '22007' || e.code === '22008') return res.status(400).json({ error: 'Invalid date' });
    if (e.code === '22P02') return res.status(400).json({ error: 'Bad request' });
    throw e;
  };

  app.get('/api/students', auth, only('school_admin', 'teacher'), wrap(async (req, res) => {
    const p = [req.user.school_id];
    let w = 's.school_id=$1';
    if (req.query.class_id) { p.push(req.query.class_id); w += ` AND s.class_id=$${p.length}`; }
    if (req.query.q) { p.push('%' + req.query.q + '%'); w += ` AND (s.full_name ILIKE $${p.length} OR s.admission_no ILIKE $${p.length})`; }
    try {
      const r = await pool.query(
        `SELECT s.id, s.admission_no, s.full_name, s.gender, to_char(s.date_of_birth,'YYYY-MM-DD') AS date_of_birth,
                s.class_id, c.name AS class_name, c.stream
         FROM students s LEFT JOIN classes c ON c.id=s.class_id
         WHERE ${w} ORDER BY s.full_name LIMIT 500`, p);
      res.json(r.rows);
    } catch (e) { fail(e, res); }
  }));

  app.post('/api/students', ...admin, wrap(async (req, res) => {
    const { admission_no, full_name, gender, date_of_birth, class_id } = req.body;
    if (!clean(admission_no) || !clean(full_name)) return res.status(400).json({ error: 'Name and admission number required' });
    if (!(await classOk(clean(class_id), req.user.school_id))) return res.status(400).json({ error: 'Bad class' });
    try {
      const r = await pool.query(
        'INSERT INTO students (school_id,admission_no,full_name,gender,date_of_birth,class_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
        [req.user.school_id, clean(admission_no), clean(full_name), clean(gender), clean(date_of_birth), clean(class_id)]);
      res.json(r.rows[0]);
    } catch (e) { fail(e, res); }
  }));

  app.put('/api/students/:id', ...admin, wrap(async (req, res) => {
    const { admission_no, full_name, gender, date_of_birth, class_id } = req.body;
    if (!clean(admission_no) || !clean(full_name)) return res.status(400).json({ error: 'Name and admission number required' });
    if (!(await classOk(clean(class_id), req.user.school_id))) return res.status(400).json({ error: 'Bad class' });
    try {
      await pool.query(
        'UPDATE students SET admission_no=$1, full_name=$2, gender=$3, date_of_birth=$4, class_id=$5 WHERE id=$6 AND school_id=$7',
        [clean(admission_no), clean(full_name), clean(gender), clean(date_of_birth), clean(class_id), req.params.id, req.user.school_id]);
      res.json({ ok: true });
    } catch (e) { fail(e, res); }
  }));

  app.delete('/api/students/:id', ...admin, wrap(async (req, res) => {
    try {
      await pool.query('DELETE FROM students WHERE id=$1 AND school_id=$2', [req.params.id, req.user.school_id]);
      res.json({ ok: true });
    } catch (e) { fail(e, res); }
  }));

  app.post('/api/students/bulk', ...admin, wrap(async (req, res) => {
    const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
    if (!rows.length || rows.length > 1000) return res.status(400).json({ error: 'Send 1 to 1000 students at a time' });
    const s = req.user.school_id;
    const cl = await pool.query('SELECT id,name,stream FROM classes WHERE school_id=$1', [s]);
    const map = {};
    cl.rows.forEach((c) => {
      const n = c.name.toLowerCase().trim();
      if (c.stream) map[n + ' - ' + c.stream.toLowerCase().trim()] = c.id;
      if (!map[n]) map[n] = c.id;
    });
    let added = 0, skipped = 0;
    const errors = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] || {};
      const no = clean(r.admission_no), name = clean(r.full_name);
      if (!no || !name) { errors.push('Row ' + (i + 2) + ': name or admission_no missing'); continue; }
      const cn = clean(r.class);
      let cid = null;
      if (cn) {
        cid = map[cn.toLowerCase()] || null;
        if (!cid) { errors.push('Row ' + (i + 2) + ': class "' + cn + '" not found'); continue; }
      }
      const dob = clean(r.date_of_birth);
      const d = dob && /^\d{4}-\d{2}-\d{2}$/.test(dob) ? dob : null;
      try {
        const q = await pool.query(
          'INSERT INTO students (school_id,admission_no,full_name,gender,date_of_birth,class_id) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (school_id,admission_no) DO NOTHING',
          [s, no, name, clean(r.gender), d, cid]);
        if (q.rowCount) added++; else skipped++;
      } catch (e) { errors.push('Row ' + (i + 2) + ': invalid data'); }
    }
    res.json({ added, skipped, errors: errors.slice(0, 30) });
  }));
};
