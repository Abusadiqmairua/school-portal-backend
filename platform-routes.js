const crypto = require('crypto');
const bcrypt = require('bcryptjs');

module.exports = (app, pool, auth, only, wrap) => {
  const sa = [auth, only('super_admin')];
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  const num = (v) => Number(v) || 0;
  const LAG = (c) => `to_char(${c} AT TIME ZONE 'Africa/Lagos','DD Mon YYYY HH24:MI')`;

  const SCHOOL_Q = `SELECT s.id,s.name,s.code,s.is_active,s.fee_per_student,
      to_char(s.created_at AT TIME ZONE 'Africa/Lagos','DD Mon YYYY') AS created,
      (SELECT count(*) FROM students st WHERE st.school_id=s.id AND st.is_active=true) AS students,
      (SELECT count(*) FROM billing_events b WHERE b.school_id=s.id) AS added,
      (SELECT COALESCE(sum(fee),0) FROM billing_events b WHERE b.school_id=s.id) AS billed,
      (SELECT COALESCE(sum(amount),0) FROM school_payments p WHERE p.school_id=s.id) AS paid,
      (SELECT count(*) FROM users u WHERE u.school_id=s.id AND u.role IN ('teacher','accountant','school_admin')) AS staff,
      (SELECT count(*) FROM users u WHERE u.school_id=s.id AND u.role='parent') AS parents,
      (SELECT count(*) FROM audit_log a WHERE a.school_id=s.id AND a.created_at > now() - interval '7 days') AS acts7,
      ${LAG('(SELECT max(a.created_at) FROM audit_log a WHERE a.school_id=s.id)')} AS last_activity,
      ${LAG('(SELECT max(u.last_login) FROM users u WHERE u.school_id=s.id)')} AS last_login
    FROM schools s`;

  const shape = (r) => ({
    id: r.id, name: r.name, code: r.code, is_active: r.is_active, created: r.created,
    fee: num(r.fee_per_student), students: num(r.students), added: num(r.added),
    billed: num(r.billed), paid: num(r.paid), owing: num(r.billed) - num(r.paid),
    staff: num(r.staff), parents: num(r.parents), acts7: num(r.acts7),
    last_activity: r.last_activity, last_login: r.last_login,
  });

  app.get('/api/platform/overview', ...sa, wrap(async (req, res) => {
    const r = await pool.query(SCHOOL_Q + ' ORDER BY s.created_at DESC');
    const schools = r.rows.map(shape);
    const t = schools.reduce((a, x) => ({
      schools: a.schools + 1, students: a.students + x.students, billed: a.billed + x.billed, paid: a.paid + x.paid,
    }), { schools: 0, students: 0, billed: 0, paid: 0 });
    t.owing = t.billed - t.paid;
    res.json({ totals: t, schools });
  }));

  app.get('/api/platform/activity', ...sa, wrap(async (req, res) => {
    const r = await pool.query(
      `SELECT a.user_name,a.role,a.action,a.detail,s.name AS school,${LAG('a.created_at')} AS at
       FROM audit_log a JOIN schools s ON s.id=a.school_id ORDER BY a.created_at DESC LIMIT 40`);
    res.json(r.rows);
  }));

  app.post('/api/platform/schools', ...sa, wrap(async (req, res) => {
    const b = req.body;
    const name = String(b.name || '').trim();
    const code = String(b.code || '').trim().toLowerCase();
    const aname = String(b.admin_name || '').trim();
    const aemail = String(b.admin_email || '').trim().toLowerCase();
    const apw = String(b.admin_password || '');
    const fee = Number(b.fee_per_student || 0);
    if (!name || !code || !aname || !aemail) return res.status(400).json({ error: 'All fields are required' });
    if (!/^[a-z0-9-]{2,20}$/.test(code)) return res.status(400).json({ error: 'School code: 2 to 20 letters, numbers or dash' });
    if (apw.length < 6) return res.status(400).json({ error: 'The admin password needs at least 6 characters' });
    if (isNaN(fee) || fee < 0) return res.status(400).json({ error: 'Enter a valid fee per student' });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const s = await client.query('INSERT INTO schools (name,code,fee_per_student) VALUES ($1,$2,$3) RETURNING id', [name, code, fee]);
      const id = s.rows[0].id;
      await client.query(
        "INSERT INTO users (school_id,full_name,email,password_hash,role) VALUES ($1,$2,$3,$4,'school_admin')",
        [id, aname, aemail, await bcrypt.hash(apw, 10)]);
      const grades = [['A', 70, 100, 'Excellent'], ['B', 60, 69, 'Very Good'], ['C', 50, 59, 'Good'],
        ['D', 45, 49, 'Pass'], ['E', 40, 44, 'Fair'], ['F', 0, 39, 'Fail']];
      for (const g of grades)
        await client.query('INSERT INTO grading_scales (school_id,grade,min_score,max_score,remark) VALUES ($1,$2,$3,$4,$5)', [id, ...g]);
      await client.query('COMMIT');
      res.json({ id });
    } catch (e) {
      await client.query('ROLLBACK');
      if (e.code === '23505') return res.status(400).json({ error: 'School code or admin email already exists' });
      throw e;
    } finally {
      client.release();
    }
  }));

  app.get('/api/platform/school/:id', ...sa, wrap(async (req, res) => {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    const id = req.params.id;
    const r = await pool.query(SCHOOL_Q + ' WHERE s.id=$1', [id]);
    if (!r.rowCount) return res.status(404).json({ error: 'School not found' });
    const [staff, pays, months, act] = await Promise.all([
      pool.query(
        `SELECT id,full_name,email,staff_id,role,is_active,${LAG('last_login')} AS last_login
         FROM users WHERE school_id=$1 AND role<>'parent' ORDER BY (role='school_admin') DESC, full_name`, [id]),
      pool.query(
        `SELECT id,amount,note,to_char(paid_on,'DD Mon YYYY') AS paid_on FROM school_payments
         WHERE school_id=$1 ORDER BY school_payments.paid_on DESC, id DESC`, [id]),
      pool.query(
        `SELECT to_char(date_trunc('month', created_at AT TIME ZONE 'Africa/Lagos'),'Mon YYYY') AS month,
                count(*) AS n, COALESCE(sum(fee),0) AS fee
         FROM billing_events WHERE school_id=$1
         GROUP BY date_trunc('month', created_at AT TIME ZONE 'Africa/Lagos')
         ORDER BY date_trunc('month', created_at AT TIME ZONE 'Africa/Lagos') DESC LIMIT 12`, [id]),
      pool.query(
        `SELECT user_name,role,action,detail,${LAG('created_at')} AS at FROM audit_log
         WHERE school_id=$1 ORDER BY created_at DESC LIMIT 40`, [id]),
    ]);
    res.json({
      school: shape(r.rows[0]),
      staff: staff.rows,
      payments: pays.rows.map((x) => Object.assign({}, x, { amount: num(x.amount) })),
      months: months.rows.map((x) => ({ month: x.month, n: num(x.n), fee: num(x.fee) })),
      activity: act.rows,
    });
  }));

  app.put('/api/platform/school/:id/fee', ...sa, wrap(async (req, res) => {
    const fee = Number(req.body.fee_per_student);
    if (!isId(req.params.id) || isNaN(fee) || fee < 0 || fee > 1000000) return res.status(400).json({ error: 'Enter a valid fee' });
    await pool.query('UPDATE schools SET fee_per_student=$1 WHERE id=$2', [fee, req.params.id]);
    res.json({ ok: true });
  }));

  app.put('/api/platform/school/:id/active', ...sa, wrap(async (req, res) => {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    await pool.query('UPDATE schools SET is_active=$1 WHERE id=$2', [!!req.body.active, req.params.id]);
    res.json({ ok: true });
  }));

  app.post('/api/platform/school/:id/payment', ...sa, wrap(async (req, res) => {
    const amt = Number(req.body.amount);
    if (!isId(req.params.id) || isNaN(amt) || amt <= 0) return res.status(400).json({ error: 'Enter a valid amount' });
    const d = String(req.body.paid_on || '');
    await pool.query(
      'INSERT INTO school_payments (school_id,amount,note,paid_on) VALUES ($1,$2,$3,COALESCE($4::date,CURRENT_DATE))',
      [req.params.id, amt, String(req.body.note || '').trim().slice(0, 200) || null, /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null]);
    res.json({ ok: true });
  }));

  app.delete('/api/platform/payment/:id', ...sa, wrap(async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    await pool.query('DELETE FROM school_payments WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
  }));

  app.post('/api/platform/school/:id/reset-admin', ...sa, wrap(async (req, res) => {
    const uid = req.body.user_id;
    if (!isId(req.params.id) || !isId(uid)) return res.status(400).json({ error: 'Bad request' });
    const pw = String(crypto.randomInt(10000000, 100000000));
    const r = await pool.query(
      "UPDATE users SET password_hash=$1, is_active=true WHERE id=$2 AND school_id=$3 AND role='school_admin' RETURNING full_name,email",
      [await bcrypt.hash(pw, 10), uid, req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Admin not found' });
    res.json({ name: r.rows[0].full_name, email: r.rows[0].email, password: pw });
  }));
    // School admin: own balance for the reminder banner
  app.get('/api/billing/balance', auth, only('school_admin'), wrap(async (req, res) => {
    const r = await pool.query(
      `SELECT (SELECT COALESCE(sum(fee),0) FROM billing_events WHERE school_id=$1) -
              (SELECT COALESCE(sum(amount),0) FROM school_payments WHERE school_id=$1) AS owing`,
      [req.user.school_id]);
    res.json({ owing: Math.max(0, num(r.rows[0].owing)) });
  }));
};
