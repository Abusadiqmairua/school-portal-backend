const crypto = require('crypto');
const bcrypt = require('bcryptjs');

module.exports = (app, pool, auth, only, wrap) => {
  const admin = [auth, only('school_admin')];
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  const clean = (v, max) => {
    if (v === undefined || v === null) return null;
    v = String(v).trim();
    return v === '' ? null : v.slice(0, max || 200);
  };
  const normPhone = (v) => {
    const d = String(v || '').replace(/\D/g, '');
    if (!d) return null;
    if (d.startsWith('234') && d.length === 13) return '0' + d.slice(3);
    return d;
  };
  const newPass = () => String(crypto.randomInt(100000, 1000000));

  app.get('/api/school/portal', ...admin, wrap(async (req, res) => {
    const r = await pool.query(
      'SELECT parent_portal_enabled,withhold_unpaid,block_arrears,bank_name,bank_account_name,bank_account_no FROM schools WHERE id=$1',
      [req.user.school_id]);
    res.json(r.rows[0]);
  }));

  app.put('/api/school/portal', ...admin, wrap(async (req, res) => {
    const b = req.body;
    await pool.query(
      `UPDATE schools SET parent_portal_enabled=$1, withhold_unpaid=$2, block_arrears=$3,
         bank_name=$4, bank_account_name=$5, bank_account_no=$6 WHERE id=$7`,
      [!!b.parent_portal_enabled, !!b.withhold_unpaid, !!b.block_arrears,
       clean(b.bank_name, 80), clean(b.bank_account_name, 100), clean(b.bank_account_no, 30), req.user.school_id]);
    res.json({ ok: true });
  }));

  app.get('/api/parents', ...admin, wrap(async (req, res) => {
    const r = await pool.query(
      `SELECT g.id, g.full_name, g.phone,
        (SELECT COUNT(*) FROM students s WHERE s.guardian_id=g.id AND s.is_active=true) AS children,
        (SELECT COUNT(*) FROM users u WHERE u.guardian_id=g.id) AS has_login
       FROM guardians g WHERE g.school_id=$1 ORDER BY g.full_name LIMIT 1000`, [req.user.school_id]);
    res.json(r.rows.map((x) => ({
      id: x.id, full_name: x.full_name, phone: x.phone,
      children: Number(x.children), has_login: Number(x.has_login) > 0,
    })));
  }));

  async function makeLogin(s, g) {
    const phone = normPhone(g.phone);
    if (!phone) return { error: 'no phone number' };
    const pw = newPass();
    const hash = await bcrypt.hash(pw, 10);
    try {
      await pool.query(
        "INSERT INTO users (school_id,full_name,email,phone,password_hash,role,guardian_id) VALUES ($1,$2,NULL,$3,$4,'parent',$5)",
        [s, g.full_name, phone, hash, g.id]);
      return { phone, password: pw };
    } catch (e) {
      if (e.code === '23505') return { error: 'phone already used by another login' };
      throw e;
    }
  }

  app.post('/api/parents/create', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id;
    let list;
    if (req.body.all) {
      list = (await pool.query(
        `SELECT g.id,g.full_name,g.phone FROM guardians g
         WHERE g.school_id=$1 AND g.phone IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM users u WHERE u.guardian_id=g.id)
         ORDER BY g.full_name LIMIT 300`, [s])).rows;
    } else {
      if (!isId(req.body.guardian_id)) return res.status(400).json({ error: 'Bad request' });
      list = (await pool.query(
        `SELECT g.id,g.full_name,g.phone FROM guardians g
         WHERE g.id=$1 AND g.school_id=$2 AND NOT EXISTS (SELECT 1 FROM users u WHERE u.guardian_id=g.id)`,
        [req.body.guardian_id, s])).rows;
    }
    const created = [], skipped = [];
    for (const g of list) {
      const r = await makeLogin(s, g);
      if (r.error) skipped.push({ name: g.full_name, reason: r.error });
      else created.push({ name: g.full_name, phone: r.phone, password: r.password });
    }
    res.json({ created, skipped });
  }));

  app.post('/api/parents/reset', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id;
    if (!isId(req.body.guardian_id)) return res.status(400).json({ error: 'Bad request' });
    const g = await pool.query('SELECT id,full_name,phone FROM guardians WHERE id=$1 AND school_id=$2', [req.body.guardian_id, s]);
    if (!g.rowCount) return res.status(404).json({ error: 'Guardian not found' });
    const phone = normPhone(g.rows[0].phone);
    if (!phone) return res.status(400).json({ error: 'Add a phone number for this guardian first' });
    const pw = newPass();
    const hash = await bcrypt.hash(pw, 10);
    try {
      const u = await pool.query(
        'UPDATE users SET password_hash=$1, phone=$2, is_active=true WHERE guardian_id=$3 AND school_id=$4',
        [hash, phone, g.rows[0].id, s]);
      if (!u.rowCount) return res.status(404).json({ error: 'No login yet. Create one first' });
      res.json({ name: g.rows[0].full_name, phone, password: pw });
    } catch (e) {
      if (e.code === '23505') return res.status(400).json({ error: 'This phone number is already used by another login' });
      throw e;
    }
  }));
};
