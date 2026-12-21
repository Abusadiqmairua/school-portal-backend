const bcrypt = require('bcryptjs');

module.exports = (app, pool, auth, only, wrap) => {
  const admin = [auth, only('school_admin')];
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  const STAFF = ['teacher', 'accountant', 'school_admin'];

  // add staff (now also Admin)
  app.post('/api/users', ...admin, wrap(async (req, res) => {
    const { full_name, email, password, role } = req.body;
    if (!full_name || !email || !STAFF.includes(role)) return res.status(400).json({ error: 'Invalid details' });
    if (String(password || '').length < 6) return res.status(400).json({ error: 'Use at least 6 characters for the password' });
    try {
      const r = await pool.query(
        'INSERT INTO users (school_id,full_name,email,password_hash,role) VALUES ($1,$2,$3,$4,$5) RETURNING id,full_name,email,role',
        [req.user.school_id, String(full_name).trim(), String(email).trim().toLowerCase(), await bcrypt.hash(String(password), 10), role]);
      res.json(r.rows[0]);
    } catch (e) {
      if (e.code === '23505') return res.status(400).json({ error: 'Email already used' });
      throw e;
    }
  }));

  app.put('/api/users/:id/password', ...admin, wrap(async (req, res) => {
    const pw = String(req.body.password || '');
    if (!isId(req.params.id) || pw.length < 6) return res.status(400).json({ error: 'Use at least 6 characters' });
    const r = await pool.query(
      "UPDATE users SET password_hash=$1 WHERE id=$2 AND school_id=$3 AND role IN ('teacher','accountant','school_admin')",
      [await bcrypt.hash(pw, 10), req.params.id, req.user.school_id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Staff member not found' });
    res.json({ ok: true });
  }));

  app.put('/api/users/:id/active', ...admin, wrap(async (req, res) => {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    if (req.params.id === req.user.id) return res.status(400).json({ error: 'You cannot switch off your own account' });
    const r = await pool.query(
      "UPDATE users SET is_active=$1 WHERE id=$2 AND school_id=$3 AND role IN ('teacher','accountant','school_admin')",
      [!!req.body.active, req.params.id, req.user.school_id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Staff member not found' });
    res.json({ ok: true });
  }));

  app.put('/api/users/:id/staff-id', ...admin, wrap(async (req, res) => {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    const v = String(req.body.staff_id || '').trim().slice(0, 30);
    if (v && !/^[A-Za-z0-9._\/-]+$/.test(v)) return res.status(400).json({ error: 'Use letters, numbers, dash or slash only' });
    try {
      const r = await pool.query(
        "UPDATE users SET staff_id=$1 WHERE id=$2 AND school_id=$3 AND role IN ('teacher','accountant','school_admin')",
        [v || null, req.params.id, req.user.school_id]);
      if (!r.rowCount) return res.status(404).json({ error: 'Staff member not found' });
      res.json({ ok: true });
    } catch (e) {
      if (e.code === '23505') return res.status(400).json({ error: 'This Staff ID is already used' });
      throw e;
    }
  }));

  // several class teachers per class
  app.get('/api/class-teachers', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id;
    const [c, t] = await Promise.all([
      pool.query(
        `SELECT c.id,c.name,c.stream,
           COALESCE((SELECT json_agg(ct.teacher_id) FROM class_teachers ct WHERE ct.class_id=c.id),'[]'::json) AS teacher_ids
         FROM classes c WHERE c.school_id=$1 ORDER BY c.name,c.stream`, [s]),
      pool.query("SELECT id,full_name FROM users WHERE school_id=$1 AND role='teacher' AND is_active=true ORDER BY full_name", [s]),
    ]);
    res.json({ classes: c.rows, teachers: t.rows });
  }));

  app.put('/api/class-teachers/:id', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id;
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    const own = await pool.query('SELECT 1 FROM classes WHERE id=$1 AND school_id=$2', [req.params.id, s]);
    if (!own.rowCount) return res.status(404).json({ error: 'Class not found' });
    const ids = (Array.isArray(req.body.teacher_ids) ? req.body.teacher_ids : []).filter(isId).slice(0, 10);
    const ok = ids.length
      ? (await pool.query("SELECT id FROM users WHERE school_id=$1 AND role='teacher' AND id=ANY($2::uuid[])", [s, ids])).rows.map((r) => r.id)
      : [];
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM class_teachers WHERE class_id=$1', [req.params.id]);
      for (const t of ok)
        await client.query('INSERT INTO class_teachers (class_id,teacher_id,school_id) VALUES ($1,$2,$3)', [req.params.id, t, s]);
      await client.query('UPDATE classes SET class_teacher_id=$1 WHERE id=$2 AND school_id=$3', [ok[0] || null, req.params.id, s]);
      await client.query('COMMIT');
      res.json({ ok: true });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }));
};
