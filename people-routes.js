const bcrypt = require('bcryptjs');

module.exports = (app, pool, auth, only, wrap) => {
  const admin = [auth, only('school_admin')];
  const sa = [auth, only('super_admin')];
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  const STAFF = ['teacher', 'accountant', 'school_admin'];

  // one format for phone numbers: 08030000000. Returns null when invalid.
  const phoneOf = (v) => {
    let d = String(v || '').replace(/\D/g, '');
    if (d.startsWith('234') && d.length === 13) d = '0' + d.slice(3);
    return d.length >= 10 && d.length <= 15 ? d : null;
  };
  const staffIdOk = (v) => /^[A-Za-z0-9._\/-]+$/.test(v);
  const taken = (e, res) => {
    const c = String(e.constraint || '');
    const msg = c.includes('phone') ? 'This phone number is already used by another account'
      : c.includes('staff_id') ? 'This Staff ID is already used' : 'Email already used';
    return res.status(400).json({ error: msg });
  };

  // School Super Admin = an admin account marked is_owner
  const isOwner = async (req) =>
    (await pool.query('SELECT 1 FROM users WHERE id=$1 AND school_id=$2 AND is_owner=true', [req.user.id, req.user.school_id])).rowCount > 0;

  // may the logged-in admin change this account? Sends the error itself when not.
  const mayChange = async (req, res) => {
    const t = (await pool.query(
      "SELECT id,role,is_owner FROM users WHERE id=$1 AND school_id=$2 AND role IN ('teacher','accountant','school_admin')",
      [req.params.id, req.user.school_id])).rows[0];
    if (!t) { res.status(404).json({ error: 'Staff member not found' }); return false; }
    if (t.id === req.user.id || t.role !== 'school_admin') return true;
    if (t.is_owner) { res.status(403).json({ error: 'The School Super Admin account cannot be changed here' }); return false; }
    if (!(await isOwner(req))) { res.status(403).json({ error: 'Only the School Super Admin can manage admins' }); return false; }
    return true;
  };

  // add staff (only the School Super Admin can add an Admin)
  app.post('/api/users', ...admin, wrap(async (req, res) => {
    const { full_name, password, role } = req.body;
    const email = String(req.body.email || '').trim().toLowerCase() || null;
    const sid = String(req.body.staff_id || '').trim().slice(0, 30) || null;
    const typed = String(req.body.phone || '').trim();
    const phone = phoneOf(typed);
    if (!String(full_name || '').trim() || !STAFF.includes(role)) return res.status(400).json({ error: 'Invalid details' });
    if (typed && !phone) return res.status(400).json({ error: 'Enter a valid phone number' });
    if (sid && !staffIdOk(sid)) return res.status(400).json({ error: 'Staff ID: use letters, numbers, dash or slash only' });
    if (!email && !phone) return res.status(400).json({ error: 'Enter a phone number or an email' });
    if (role === 'school_admin' && !(await isOwner(req)))
      return res.status(403).json({ error: 'Only the School Super Admin can add an admin' });
    if (String(password || '').length < 6) return res.status(400).json({ error: 'Use at least 6 characters for the password' });
    try {
      const r = await pool.query(
        'INSERT INTO users (school_id,full_name,email,password_hash,role,phone,staff_id) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id,full_name,email,role,phone,staff_id',
        [req.user.school_id, String(full_name).trim(), email, await bcrypt.hash(String(password), 10), role, phone, sid]);
      res.json(r.rows[0]);
    } catch (e) {
      if (e.code === '23505') return taken(e, res);
      throw e;
    }
  }));

  // add or change a staff member's phone number
  app.put('/api/users/:id/phone', ...admin, wrap(async (req, res) => {
    const phone = phoneOf(req.body.phone);
    if (!isId(req.params.id) || !phone) return res.status(400).json({ error: 'Enter a valid phone number' });
    if (!(await mayChange(req, res))) return;
    try {
      await pool.query('UPDATE users SET phone=$1 WHERE id=$2 AND school_id=$3',
        [phone, req.params.id, req.user.school_id]);
      res.json({ ok: true });
    } catch (e) {
      if (e.code === '23505') return taken(e, res);
      throw e;
    }
  }));

  app.put('/api/users/:id/password', ...admin, wrap(async (req, res) => {
    const pw = String(req.body.password || '');
    if (!isId(req.params.id) || pw.length < 6) return res.status(400).json({ error: 'Use at least 6 characters' });
    if (!(await mayChange(req, res))) return;
    await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2 AND school_id=$3',
      [await bcrypt.hash(pw, 10), req.params.id, req.user.school_id]);
    res.json({ ok: true });
  }));

  app.put('/api/users/:id/active', ...admin, wrap(async (req, res) => {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    if (req.params.id === req.user.id) return res.status(400).json({ error: 'You cannot switch off your own account' });
    if (!(await mayChange(req, res))) return;
    await pool.query('UPDATE users SET is_active=$1 WHERE id=$2 AND school_id=$3',
      [!!req.body.active, req.params.id, req.user.school_id]);
    res.json({ ok: true });
  }));

  app.put('/api/users/:id/staff-id', ...admin, wrap(async (req, res) => {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    const v = String(req.body.staff_id || '').trim().slice(0, 30);
    if (v && !/^[A-Za-z0-9._\/-]+$/.test(v)) return res.status(400).json({ error: 'Use letters, numbers, dash or slash only' });
    if (!(await mayChange(req, res))) return;
    try {
      await pool.query('UPDATE users SET staff_id=$1 WHERE id=$2 AND school_id=$3',
        [v || null, req.params.id, req.user.school_id]);
      res.json({ ok: true });
    } catch (e) {
      if (e.code === '23505') return res.status(400).json({ error: 'This Staff ID is already used' });
      throw e;
    }
  }));

  // platform super admin chooses each school's School Super Admin
  app.get('/api/platform/school/:id/owners', ...sa, wrap(async (req, res) => {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    const r = await pool.query('SELECT id FROM users WHERE school_id=$1 AND is_owner=true', [req.params.id]);
    res.json(r.rows.map((x) => x.id));
  }));

  app.put('/api/platform/school/:id/owner', ...sa, wrap(async (req, res) => {
    const uid = req.body.user_id;
    if (!isId(req.params.id) || !isId(uid)) return res.status(400).json({ error: 'Bad request' });
    const r = await pool.query(
      "UPDATE users SET is_owner=$1 WHERE id=$2 AND school_id=$3 AND role='school_admin'",
      [!!req.body.owner, uid, req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Admin not found' });
    res.json({ ok: true });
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
