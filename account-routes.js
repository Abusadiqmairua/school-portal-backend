const bcrypt = require('bcryptjs');

module.exports = (app, pool, auth, only, wrap) => {
  const admin = [auth, only('school_admin')];
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  const normPhone = (v) => {
    const d = String(v || '').replace(/\D/g, '');
    if (!d) return null;
    if (d.startsWith('234') && d.length === 13) return '0' + d.slice(3);
    return d;
  };

  app.get('/api/me', auth, wrap(async (req, res) => {
    const r = await pool.query('SELECT id,full_name,email,phone,role FROM users WHERE id=$1', [req.user.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Not found' });
    res.json(r.rows[0]);
  }));

  app.put('/api/me', auth, wrap(async (req, res) => {
    const name = String(req.body.full_name || '').trim().slice(0, 100);
    if (!name) return res.status(400).json({ error: 'Name is required' });
    try {
      if (req.user.role === 'parent')
        await pool.query('UPDATE users SET full_name=$1 WHERE id=$2', [name, req.user.id]);
      else
        await pool.query('UPDATE users SET full_name=$1, phone=$2 WHERE id=$3', [name, normPhone(req.body.phone), req.user.id]);
      res.json({ ok: true });
    } catch (e) {
      if (e.code === '23505') return res.status(400).json({ error: 'This phone number is already used by another login' });
      throw e;
    }
  }));

  app.post('/api/me/password', auth, wrap(async (req, res) => {
    const cur = String(req.body.current || '');
    const nw = String(req.body.new_password || '');
    if (nw.length < 6) return res.status(400).json({ error: 'Use at least 6 characters' });
    const r = await pool.query('SELECT password_hash FROM users WHERE id=$1', [req.user.id]);
    if (!r.rowCount || !(await bcrypt.compare(cur, r.rows[0].password_hash)))
      return res.status(400).json({ error: 'Current password is wrong' });
    await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2', [await bcrypt.hash(nw, 10), req.user.id]);
    res.json({ ok: true });
  }));

  // ----- admin: manage staff -----
  app.put('/api/users/:id/password', ...admin, wrap(async (req, res) => {
    const pw = String(req.body.password || '');
    if (!isId(req.params.id) || pw.length < 6) return res.status(400).json({ error: 'Use at least 6 characters' });
    const r = await pool.query(
      "UPDATE users SET password_hash=$1 WHERE id=$2 AND school_id=$3 AND role IN ('teacher','accountant')",
      [await bcrypt.hash(pw, 10), req.params.id, req.user.school_id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Staff member not found' });
    res.json({ ok: true });
  }));

  app.put('/api/users/:id/active', ...admin, wrap(async (req, res) => {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    const r = await pool.query(
      "UPDATE users SET is_active=$1 WHERE id=$2 AND school_id=$3 AND role IN ('teacher','accountant')",
      [!!req.body.active, req.params.id, req.user.school_id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Staff member not found' });
    res.json({ ok: true });
  }));

  // ----- admin: dashboard -----
  app.get('/api/dashboard', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id;
    const tr = await pool.query(
      `SELECT t.id,t.name,t.is_locked,se.name AS session_name
       FROM terms t JOIN sessions se ON se.id=t.session_id WHERE t.school_id=$1 AND t.is_current=true LIMIT 1`, [s]);
    const term = tr.rows[0] || null;
    const [stu, cls, staff, par, att, recent] = await Promise.all([
      pool.query('SELECT COUNT(*) AS n FROM students WHERE school_id=$1 AND is_active=true', [s]),
      pool.query('SELECT COUNT(*) AS n FROM classes WHERE school_id=$1', [s]),
      pool.query("SELECT COUNT(*) AS n FROM users WHERE school_id=$1 AND role IN ('teacher','accountant') AND is_active=true", [s]),
      pool.query("SELECT COUNT(*) AS n FROM users WHERE school_id=$1 AND role='parent'", [s]),
      pool.query('SELECT status,COUNT(*) AS n FROM attendance WHERE school_id=$1 AND att_date=CURRENT_DATE GROUP BY status', [s]),
      pool.query(
        `SELECT p.amount,to_char(p.paid_on,'DD Mon') AS paid_on,s.full_name
         FROM payments p JOIN students s ON s.id=p.student_id
         WHERE p.school_id=$1 ORDER BY p.created_at DESC LIMIT 5`, [s]),
    ]);
    let fees = null;
    if (term) {
      const b = await pool.query(
        `SELECT COALESCE(SUM(f.amount),0) AS billed FROM students st
         JOIN fee_structures f ON f.school_id=st.school_id AND f.term_id=$2 AND (f.class_id IS NULL OR f.class_id=st.class_id)
         WHERE st.school_id=$1 AND st.is_active=true`, [s, term.id]);
      const p = await pool.query('SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE school_id=$1 AND term_id=$2', [s, term.id]);
      fees = { billed: Number(b.rows[0].billed), paid: Number(p.rows[0].paid) };
    }
    const attendance = { present: 0, absent: 0, late: 0, excused: 0 };
    att.rows.forEach((x) => { attendance[x.status] = Number(x.n); });
    res.json({
      students: Number(stu.rows[0].n), classes: Number(cls.rows[0].n),
      staff: Number(staff.rows[0].n), parents: Number(par.rows[0].n),
      term, attendance, fees,
      recent: recent.rows.map((r) => ({ amount: Number(r.amount), paid_on: r.paid_on, full_name: r.full_name })),
    });
  }));
};
