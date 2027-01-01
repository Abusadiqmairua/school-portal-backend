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

  // Login with email, phone number, or Staff ID (Staff ID needs the school's own link)
  app.post('/api/login', wrap(async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Login and password required' });
    const idf = String(email).trim().toLowerCase();
    const key = req.ip + '|' + idf;
    const f = fails.get(key);
    if (f && f.n >= MAX && Date.now() - f.t < WINDOW)
      return res.status(429).json({ error: 'Too many attempts. Please wait 15 minutes and try again.' });

    // only treat the text as a phone number when it looks like one
    let ph = null;
    if (/^\+?[\d\s()-]+$/.test(idf)) {
      const digits = idf.replace(/\D/g, '');
      if (digits.length >= 10) ph = digits.startsWith('234') && digits.length === 13 ? '0' + digits.slice(3) : digits;
    }
    const sc = String(req.body.school || '').trim().toLowerCase();
    // on a school's own link, only that school's accounts (and the platform super admin) can match
    const r = await pool.query(
      `SELECT * FROM users WHERE is_active=true
         AND ($3='' OR school_id IS NULL OR school_id=(SELECT id FROM schools WHERE code=$3))
         AND (lower(email)=$1
           OR (phone IS NOT NULL AND phone=$2)
           OR ($3<>'' AND staff_id IS NOT NULL AND lower(staff_id)=$1))
       LIMIT 10`,
      [idf, ph, sc]);

    // several accounts can share a phone number: the password decides which one
    const matches = [];
    for (const x of r.rows)
      if (await bcrypt.compare(String(password), x.password_hash)) matches.push(x);

    if (!matches.length) {
      fails.set(key, { n: (f && Date.now() - f.t < WINDOW ? f.n : 0) + 1, t: Date.now() });
      return res.status(401).json({ error: 'Wrong login or password' });
    }
    if (matches.length > 1)
      return res.status(409).json({ error: sc ? 'More than one account matches. Use your email or Staff ID.' : 'Please use your school’s own link to log in.' });
    const u = matches[0];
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

  // staff list with Staff IDs and phone numbers (setting a Staff ID is in people-routes)
  app.get('/api/staff-list', auth, only('school_admin'), wrap(async (req, res) => {
    const r = await pool.query(
      "SELECT id,full_name,email,phone,staff_id,role,is_active,is_owner FROM users WHERE school_id=$1 AND role<>'parent' ORDER BY full_name",
      [req.user.school_id]);
    res.json(r.rows);
  }));
};
