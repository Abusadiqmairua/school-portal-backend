const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 5,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 15000,
  keepAlive: true,
});
const SECRET = process.env.JWT_SECRET;
const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

// ---------- health check ----------
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'Zenda School Portal'
  });
});

// ---------- helpers ----------
const wrap = (fn) => (req, res) =>
  fn(req, res).catch((e) => {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  });

async function auth(req, res, next) {
  const h = req.headers.authorization || '';
  let user;
  try {
    user = jwt.verify(h.replace('Bearer ', ''), SECRET);
  } catch {
    return res.status(401).json({ error: 'Please login' });
  }

  // Suspended schools and deactivated users are stopped at once
  try {
    const r = await pool.query(
      `SELECT u.is_active AS user_active, u.school_id, s.is_active AS school_active
       FROM users u LEFT JOIN schools s ON s.id=u.school_id WHERE u.id=$1`,
      [user.id]
    );
    const row = r.rows[0];
    if (!row || row.user_active === false)
      return res.status(401).json({ error: 'Please login' });
    if (row.school_id && !row.school_active)
      return res.status(401).json({ error: 'School is disabled' });
  } catch (e) {
    console.error('Auth check failed:', e.message);
    return res.status(500).json({ error: 'Server error' });
  }

  req.user = user;
  next();
}
const only = (...roles) => (req, res, next) =>
  roles.includes(req.user.role)
    ? next()
    : res.status(403).json({ error: 'Not allowed' });

// loads a route file; if it is missing or broken the site stays up and the log names the file
function load(name) {
  try {
    require('./' + name)(app, pool, auth, only, wrap);
  } catch (e) {
    console.error('*** ' + name + ' SKIPPED: ' + e.message);
  }
}

// ---------- seed super admin ----------
async function seed() {
  const r = await pool.query("SELECT 1 FROM users WHERE role='super_admin'");
  if (r.rowCount === 0 && process.env.SUPER_EMAIL && process.env.SUPER_PASSWORD) {
    const hash = await bcrypt.hash(process.env.SUPER_PASSWORD, 10);
    await pool.query(
      "INSERT INTO users (full_name,email,password_hash,role) VALUES ('Super Admin',$1,$2,'super_admin')",
      [process.env.SUPER_EMAIL.toLowerCase(), hash]
    );
    console.log('Super admin created');
  }
}

// ---------- routes ----------
load('safety-routes');

const fs = require('fs');
const pathMod = require('path');
app.get(/^\/([\w-]+\.html)?$/, (req, res, next) => {
  const f = req.path === '/' ? 'index.html' : pathMod.basename(req.path);
  fs.readFile(pathMod.join(__dirname, 'public', f), 'utf8', (e, html) => {
    if (e) return next();
    const tags = '<script src="/nav.js?v=3"></script><script src="/bell.js?v=1"></script></body>';
    res.set('Cache-Control', 'no-cache').type('html').send(html.replace('</head>', '<script src="/domain.js?v=1"></script><script src="/loading.js?v=1"></script></head>').replace('</body>', tags));
  });
});
app.use(express.static('public'));
load('login-routes');
load('people-routes');

// Login (staff by email, parents by phone number)
app.post('/api/login', wrap(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Login and password required' });
  const idf = String(email).trim().toLowerCase();
  const digits = idf.replace(/\D/g, '');
  const ph = digits.startsWith('234') && digits.length === 13 ? '0' + digits.slice(3) : digits;
  const r = await pool.query(
    'SELECT * FROM users WHERE (lower(email)=$1 OR (phone IS NOT NULL AND phone=$2)) AND is_active=true',
    [idf, ph]
  );
  const u = r.rows[0];
  if (!u || !(await bcrypt.compare(password, u.password_hash)))
    return res.status(401).json({ error: 'Wrong login or password' });

  let school = null;
  if (u.school_id) {
    const s = await pool.query(
      'SELECT id,name,code,logo_url,is_active,parent_portal_enabled FROM schools WHERE id=$1',
      [u.school_id]
    );
    school = s.rows[0];
    if (!school || !school.is_active) return res.status(403).json({ error: 'School is disabled' });
    if (u.role === 'parent' && school.parent_portal_enabled === false)
      return res.status(403).json({ error: 'The parent portal is switched off for this school' });
  }
  const token = jwt.sign(
    { id: u.id, role: u.role, school_id: u.school_id, name: u.full_name, guardian_id: u.guardian_id },
    SECRET,
    { expiresIn: '7d' }
  );
  res.json({ token, user: { id: u.id, name: u.full_name, email: u.email, role: u.role }, school });
}));

// Super admin: create a school + its admin
app.post('/api/schools', auth, only('super_admin'), wrap(async (req, res) => {
  const { name, code, admin_name, admin_email, admin_password } = req.body;
  if (!name || !code || !admin_name || !admin_email || !admin_password)
    return res.status(400).json({ error: 'All fields required' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const s = await client.query(
      'INSERT INTO schools (name,code) VALUES ($1,$2) RETURNING *',
      [name, code.toLowerCase()]
    );
    const school = s.rows[0];
    const hash = await bcrypt.hash(admin_password, 10);
    await client.query(
      "INSERT INTO users (school_id,full_name,email,password_hash,role) VALUES ($1,$2,$3,$4,'school_admin')",
      [school.id, admin_name, admin_email.toLowerCase(), hash]
    );
    const grades = [
      ['A', 70, 100, 'Excellent'], ['B', 60, 69, 'Very Good'], ['C', 50, 59, 'Good'],
      ['D', 45, 49, 'Pass'], ['E', 40, 44, 'Fair'], ['F', 0, 39, 'Fail'],
    ];
    for (const g of grades)
      await client.query(
        'INSERT INTO grading_scales (school_id,grade,min_score,max_score,remark) VALUES ($1,$2,$3,$4,$5)',
        [school.id, ...g]
      );
    await client.query('COMMIT');
    res.json({ school });
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.code === '23505') return res.status(400).json({ error: 'School code or email already exists' });
    throw e;
  } finally {
    client.release();
  }
}));

// Super admin: list schools
app.get('/api/schools', auth, only('super_admin'), wrap(async (req, res) => {
  const r = await pool.query('SELECT id,name,code,is_active,created_at FROM schools ORDER BY created_at DESC');
  res.json(r.rows);
}));

// School admin: add staff (people-routes replaces this one when it loads)
app.post('/api/users', auth, only('school_admin'), wrap(async (req, res) => {
  const { full_name, email, password, role } = req.body;
  if (!full_name || !email || !password || !['teacher', 'accountant'].includes(role))
    return res.status(400).json({ error: 'Invalid details' });
  const hash = await bcrypt.hash(password, 10);
  try {
    const r = await pool.query(
      'INSERT INTO users (school_id,full_name,email,password_hash,role) VALUES ($1,$2,$3,$4,$5) RETURNING id,full_name,email,role',
      [req.user.school_id, full_name, email.toLowerCase(), hash, role]
    );
    res.json(r.rows[0]);
  } catch (e) {
    if (e.code === '23505') return res.status(400).json({ error: 'Email already used' });
    throw e;
  }
}));

app.get('/api/users', auth, only('school_admin'), wrap(async (req, res) => {
  const r = await pool.query(
    "SELECT id,full_name,email,role,is_active FROM users WHERE school_id=$1 AND role<>'parent' ORDER BY full_name",
    [req.user.school_id]
  );
  res.json(r.rows);
}));

load('platform-routes');
load('summary-routes');
load('assess-routes');
load('setup-routes');
load('student-routes');
load('processing-routes');
load('score-routes');
load('result-routes');
load('fee-routes');
load('attendance-routes');
load('card-routes');
load('exact-routes');
load('session-routes');
load('portal-routes');
load('parent-routes');
load('account-routes');
load('letter-routes');

const PORT = process.env.PORT || 3000;
pool.on('error', (e) => console.error('DB pool error:', e.message));
seed()
  .catch((e) => console.error('Seed skipped:', e.message))
  .then(() => app.listen(PORT, () => console.log('Running on ' + PORT)));
