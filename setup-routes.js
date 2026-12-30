module.exports = (app, pool, auth, only, wrap) => {
  const admin = [auth, only('school_admin')];
  const owns = async (table, id, school) => {
    if (!id) return true;
    const r = await pool.query(`SELECT 1 FROM ${table} WHERE id=$1 AND school_id=$2`, [id, school]);
    return r.rowCount > 0;
  };
  const clean = (v) => (v === undefined || v === null || v === '' ? null : v);

  // returns an error message, or null when the term dates are fine
  const badDates = (start, end) => {
    const ok = (d) => d === null ||
      (/^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d);
    if (!ok(start) || !ok(end)) return 'Enter a valid date';
    if (start && end && end < start) return 'End date cannot be before start date';
    return null;
  };

  app.get('/api/setup', auth, only('school_admin', 'teacher'), wrap(async (req, res) => {
    const s = req.user.school_id;
    const q = (sql) => pool.query(sql, [s]).then((r) => r.rows);
    res.json({
      sections: await q('SELECT * FROM sections WHERE school_id=$1 ORDER BY display_order, name'),
      classes: await q('SELECT c.*, s.name AS section_name FROM classes c LEFT JOIN sections s ON s.id=c.section_id WHERE c.school_id=$1 ORDER BY s.display_order, c.name, c.stream'),
      subjects: await q('SELECT b.*, s.name AS section_name FROM subjects b LEFT JOIN sections s ON s.id=b.section_id WHERE b.school_id=$1 ORDER BY b.name'),
      sessions: await q('SELECT * FROM sessions WHERE school_id=$1 ORDER BY name DESC'),
      terms: await q(`SELECT t.*, to_char(t.start_date,'YYYY-MM-DD') AS start_date, to_char(t.end_date,'YYYY-MM-DD') AS end_date, se.name AS session_name FROM terms t JOIN sessions se ON se.id=t.session_id WHERE t.school_id=$1 ORDER BY se.name DESC, t.name`),
    });
  }));

  app.post('/api/sections', ...admin, wrap(async (req, res) => {
    const { name, display_order } = req.body;
    if (!name) return res.status(400).json({ error: 'Name required' });
    const r = await pool.query('INSERT INTO sections (school_id,name,display_order) VALUES ($1,$2,$3) RETURNING *',
      [req.user.school_id, name, parseInt(display_order) || 0]);
    res.json(r.rows[0]);
  }));

  app.post('/api/classes', ...admin, wrap(async (req, res) => {
    const { name, stream, section_id } = req.body;
    if (!name) return res.status(400).json({ error: 'Class name required' });
    if (!(await owns('sections', clean(section_id), req.user.school_id))) return res.status(400).json({ error: 'Bad section' });
    const r = await pool.query('INSERT INTO classes (school_id,section_id,name,stream) VALUES ($1,$2,$3,$4) RETURNING *',
      [req.user.school_id, clean(section_id), name, clean(stream)]);
    res.json(r.rows[0]);
  }));

  app.post('/api/subjects', ...admin, wrap(async (req, res) => {
    const { name, code, section_id } = req.body;
    if (!name) return res.status(400).json({ error: 'Subject name required' });
    if (!(await owns('sections', clean(section_id), req.user.school_id))) return res.status(400).json({ error: 'Bad section' });
    const r = await pool.query('INSERT INTO subjects (school_id,section_id,name,code) VALUES ($1,$2,$3,$4) RETURNING *',
      [req.user.school_id, clean(section_id), name, clean(code)]);
    res.json(r.rows[0]);
  }));

  app.post('/api/sessions', ...admin, wrap(async (req, res) => {
    const { name, is_current } = req.body;
    if (!name) return res.status(400).json({ error: 'Session name required' });
    if (is_current) await pool.query('UPDATE sessions SET is_current=false WHERE school_id=$1', [req.user.school_id]);
    const r = await pool.query('INSERT INTO sessions (school_id,name,is_current) VALUES ($1,$2,$3) RETURNING *',
      [req.user.school_id, name, !!is_current]);
    res.json(r.rows[0]);
  }));

  app.post('/api/terms', ...admin, wrap(async (req, res) => {
    const { session_id, name, is_current, resumption_date, next_term_fee } = req.body;
    if (!session_id || !name) return res.status(400).json({ error: 'Session and term name required' });
    const start = clean(req.body.start_date), end = clean(req.body.end_date);
    const bad = badDates(start, end);
    if (bad) return res.status(400).json({ error: bad });
    if (!(await owns('sessions', session_id, req.user.school_id))) return res.status(400).json({ error: 'Bad session' });
    if (is_current) await pool.query('UPDATE terms SET is_current=false WHERE school_id=$1', [req.user.school_id]);
    const r = await pool.query(
      'INSERT INTO terms (school_id,session_id,name,is_current,resumption_date,next_term_fee,start_date,end_date) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
      [req.user.school_id, session_id, name, !!is_current, clean(resumption_date), clean(next_term_fee), start, end]);
    res.json(r.rows[0]);
  }));

  // set or change the dates of an existing term
  app.put('/api/terms/:id/dates', ...admin, wrap(async (req, res) => {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(400).json({ error: 'Bad id' });
    const start = clean(req.body.start_date), end = clean(req.body.end_date);
    const bad = badDates(start, end);
    if (bad) return res.status(400).json({ error: bad });
    const r = await pool.query('UPDATE terms SET start_date=$1, end_date=$2 WHERE id=$3 AND school_id=$4',
      [start, end, req.params.id, req.user.school_id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Term not found' });
    res.json({ ok: true });
  }));

  const T = { sections: 1, classes: 1, subjects: 1, sessions: 1, terms: 1 };
  app.delete('/api/setup/:table/:id', ...admin, wrap(async (req, res) => {
    if (!T[req.params.table]) return res.status(400).json({ error: 'Bad request' });
    try {
      await pool.query(`DELETE FROM ${req.params.table} WHERE id=$1 AND school_id=$2`, [req.params.id, req.user.school_id]);
      res.json({ ok: true });
    } catch (e) {
      if (e.code === '22P02') return res.status(400).json({ error: 'Bad id' });
      throw e;
    }
  }));
};
