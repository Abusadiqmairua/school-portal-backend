const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

module.exports = (app, pool, auth, only, wrap) => {
  app.set('trust proxy', 1);
  const SECRET = process.env.JWT_SECRET;
  const fails = new Map();
  const WINDOW = 15 * 60 * 1000;
  const MAX = 8;
  setInterval(() => {
    const n = Date.now();
    for (const [k, v] of fails) if (n - v.t > WINDOW) fails.delete(k);
  }, 600000).unref();

  // branding for the login page (public, only safe fields)
  app.get('/api/public/school', wrap(async (req, res) => {
    const code = String(req.query.code || '').trim().toLowerCase();
    if (!code) return res.json(null);
    const r = await pool.query('SELECT name,motto,logo_url,phone FROM schools WHERE code=$1 AND is_active=true', [code]);
    res.json(r.rows[0] || null);
  }));

  app.post('/api/login', wrap(async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Login and password required' });
    const idf = String(email).trim().toLowerCase();
    const key = req.ip + '|' + idf;
    const f = fails.get(key);
    if (f && f.n >= MAX && Date.now() - f.t < WINDOW)
      return res.status(429).json({ error: 'Too many attempts. Please wait 15 minutes and try again.' });

    const digits = idf.replace(/\D/g, '');
    const ph = digits.startsWith('234') && digits.length === 13 ? '0' + digits.slice(3) : digits;
    const sc = String(req.body.school || '').trim().toLowerCase();
    const r = await pool.query(
      `SELECT * FROM users WHERE is_active=true AND (
         lower(email)=$1
         OR (phone IS NOT NULL AND phone=$2)
         OR (staff_id IS NOT NULL AND lower(staff_id)=$1 AND $3<>'' AND school_id=(SELECT id FROM schools WHERE code=$3)))`,
      [idf, ph, sc]);
    const u = r.rows[0];
    if (!u || !(await bcrypt.compare(String(password), u.password_hash))) {
      fails.set(key, { n: (f && Date.now() - f.t < WINDOW ? f.n : 0) + 1, t: Date.now() });
      return res.status(401).json({ error: 'Wrong login or password' });
    }
    fails.delete(key);
    pool.query('UPDATE users SET last_login=now() WHERE id=$1', [u.id]).catch(() => {});

    let school = null;
    if (u.school_id) {
      const s = await pool.query(
        'SELECT id,name,code,logo_url,is_active,parent_portal_enabled FROM schools WHERE id=$1', [u.school_id]);
      school = s.rows[0];
      if (!school || !school.is_active) return res.status(403).json({ error: 'School is disabled' });
      if (u.role === 'parent' && school.parent_portal_enabled === false)
        return res.status(403).json({ error: 'The parent portal is switched off for this school' });
    }
    const token = jwt.sign(
      { id: u.id, role: u.role, school_id: u.school_id, name: u.full_name, guardian_id: u.guardian_id },
      SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: u.id, name: u.full_name, email: u.email, role: u.role }, school });
  }));

  // staff list with Staff IDs, and setting a Staff ID
  app.get('/api/staff-list', auth, only('school_admin'), wrap(async (req, res) => {
    const r = await pool.query(
      "SELECT id,full_name,email,staff_id,role,is_active FROM users WHERE school_id=$1 AND role<>'parent' ORDER BY full_name",
      [req.user.school_id]);
    res.json(r.rows);
  }));

  app.put('/api/users/:id/staff-id', auth, only('school_admin'), wrap(async (req, res) => {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    let v = String(req.body.staff_id || '').trim().slice(0, 30);
    if (v && !/^[A-Za-z0-9._\/-]+$/.test(v)) return res.status(400).json({ error: 'Use letters, numbers, dash or slash only' });
    try {
      const r = await pool.query(
        "UPDATE users SET staff_id=$1 WHERE id=$2 AND school_id=$3 AND role IN ('teacher','accountant')",
        [v || null, req.params.id, req.user.school_id]);
      if (!r.rowCount) return res.status(404).json({ error: 'Staff member not found' });
      res.json({ ok: true });
    } catch (e) {
      if (e.code === '23505') return res.status(400).json({ error: 'This Staff ID is already used' });
      throw e;
    }
  }));
};
