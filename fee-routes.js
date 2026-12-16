module.exports = (app, pool, auth, only, wrap) => {
  const fin = [auth, only('school_admin', 'accountant')];
  const admin = [auth, only('school_admin')];
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  const clean = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim());
  const own = async (table, id, s) =>
    isId(id) && (await pool.query(`SELECT 1 FROM ${table} WHERE id=$1 AND school_id=$2`, [id, s])).rowCount > 0;

  app.get('/api/fees/meta', ...fin, wrap(async (req, res) => {
    const s = req.user.school_id;
    const [c, t] = await Promise.all([
      pool.query('SELECT id,name,stream FROM classes WHERE school_id=$1 ORDER BY name,stream', [s]),
      pool.query(
        `SELECT t.id,t.name,t.is_current,se.name AS session_name FROM terms t
         JOIN sessions se ON se.id=t.session_id WHERE t.school_id=$1 ORDER BY se.name DESC,t.name`, [s]),
    ]);
    res.json({ classes: c.rows, terms: t.rows });
  }));

  app.get('/api/fees/structures', ...fin, wrap(async (req, res) => {
    if (!isId(req.query.term_id)) return res.status(400).json({ error: 'Select a term' });
    const r = await pool.query(
      `SELECT f.id,f.name,f.amount,f.class_id,c.name AS class_name,c.stream
       FROM fee_structures f LEFT JOIN classes c ON c.id=f.class_id
       WHERE f.school_id=$1 AND f.term_id=$2 ORDER BY f.name`, [req.user.school_id, req.query.term_id]);
    res.json(r.rows);
  }));

  app.post('/api/fees/structures', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id;
    const { term_id, class_id, name, amount } = req.body;
    const amt = Number(amount);
    if (!clean(name) || isNaN(amt) || amt < 0) return res.status(400).json({ error: 'Name and amount required' });
    if (!(await own('terms', term_id, s))) return res.status(400).json({ error: 'Bad term' });
    if (clean(class_id) && !(await own('classes', class_id, s))) return res.status(400).json({ error: 'Bad class' });
    await pool.query('INSERT INTO fee_structures (school_id,term_id,class_id,name,amount) VALUES ($1,$2,$3,$4,$5)',
      [s, term_id, clean(class_id), clean(name), amt]);
    res.json({ ok: true });
  }));

  app.delete('/api/fees/structures/:id', ...admin, wrap(async (req, res) => {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    await pool.query('DELETE FROM fee_structures WHERE id=$1 AND school_id=$2', [req.params.id, req.user.school_id]);
    res.json({ ok: true });
  }));

  app.get('/api/fees/ledger', ...fin, wrap(async (req, res) => {
    const { term_id, class_id, q } = req.query;
    if (!isId(term_id)) return res.status(400).json({ error: 'Select a term' });
    const p = [req.user.school_id, term_id];
    let w = 's.school_id=$1 AND s.is_active=true';
    if (isId(class_id)) { p.push(class_id); w += ` AND s.class_id=$${p.length}`; }
    if (clean(q)) { p.push('%' + clean(q) + '%'); w += ` AND (s.full_name ILIKE $${p.length} OR s.admission_no ILIKE $${p.length})`; }
    const r = await pool.query(
      `SELECT s.id, s.admission_no, s.full_name, c.name AS class_name, c.stream,
        COALESCE((SELECT SUM(f.amount) FROM fee_structures f
                  WHERE f.school_id=s.school_id AND f.term_id=$2 AND (f.class_id IS NULL OR f.class_id=s.class_id)),0) AS billed,
        COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.student_id=s.id AND p.term_id=$2),0) AS paid
       FROM students s LEFT JOIN classes c ON c.id=s.class_id
       WHERE ${w} ORDER BY s.full_name LIMIT 500`, p);
    res.json(r.rows);
  }));

  app.get('/api/fees/student/:id', ...fin, wrap(async (req, res) => {
    const s = req.user.school_id, { term_id } = req.query;
    if (!isId(req.params.id) || !isId(term_id)) return res.status(400).json({ error: 'Bad request' });
    const st = await pool.query(
      `SELECT s.id,s.admission_no,s.full_name,s.class_id,c.name AS class_name,c.stream
       FROM students s LEFT JOIN classes c ON c.id=s.class_id WHERE s.id=$1 AND s.school_id=$2`, [req.params.id, s]);
    if (!st.rowCount) return res.status(404).json({ error: 'Student not found' });
    const items = await pool.query(
      `SELECT name,amount FROM fee_structures
       WHERE school_id=$1 AND term_id=$2 AND (class_id IS NULL OR class_id=$3) ORDER BY name`,
      [s, term_id, st.rows[0].class_id]);
    const pays = await pool.query(
      `SELECT id,receipt_no,amount,method,note,to_char(paid_on,'DD Mon YYYY') AS paid_on
       FROM payments WHERE student_id=$1 AND term_id=$2 AND school_id=$3 ORDER BY created_at`,
      [req.params.id, term_id, s]);
    res.json({ student: st.rows[0], items: items.rows, payments: pays.rows });
  }));

  app.post('/api/fees/payments', ...fin, wrap(async (req, res) => {
    const s = req.user.school_id;
    const { student_id, term_id, amount, method, note, paid_on } = req.body;
    const amt = Number(amount);
    if (isNaN(amt) || amt <= 0) return res.status(400).json({ error: 'Enter a valid amount' });
    if (!(await own('students', student_id, s)) || !(await own('terms', term_id, s)))
      return res.status(400).json({ error: 'Bad request' });
    const d = clean(paid_on);
    const r = await pool.query(
      `INSERT INTO payments (school_id,student_id,term_id,amount,method,note,paid_on,recorded_by)
       VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7::date,CURRENT_DATE),$8) RETURNING id`,
      [s, student_id, term_id, amt, clean(method), clean(note), d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null, req.user.id]);
    res.json({ id: r.rows[0].id });
  }));

  app.delete('/api/fees/payments/:id', ...admin, wrap(async (req, res) => {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    await pool.query('DELETE FROM payments WHERE id=$1 AND school_id=$2', [req.params.id, req.user.school_id]);
    res.json({ ok: true });
  }));

  app.get('/api/fees/receipt/:id', ...fin, wrap(async (req, res) => {
    const s = req.user.school_id;
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    const r = await pool.query(
      `SELECT p.id,p.receipt_no,p.amount,p.method,p.note,to_char(p.paid_on,'DD Mon YYYY') AS paid_on,
              p.student_id,p.term_id,s.admission_no,s.full_name,s.class_id,c.name AS class_name,c.stream,
              t.name AS term_name,se.name AS session_name,u.full_name AS received_by
       FROM payments p
       JOIN students s ON s.id=p.student_id
       LEFT JOIN classes c ON c.id=s.class_id
       JOIN terms t ON t.id=p.term_id
       JOIN sessions se ON se.id=t.session_id
       LEFT JOIN users u ON u.id=p.recorded_by
       WHERE p.id=$1 AND p.school_id=$2`, [req.params.id, s]);
    if (!r.rowCount) return res.status(404).json({ error: 'Receipt not found' });
    const x = r.rows[0];
    const b = await pool.query(
      `SELECT COALESCE(SUM(amount),0) AS billed FROM fee_structures
       WHERE school_id=$1 AND term_id=$2 AND (class_id IS NULL OR class_id=$3)`, [s, x.term_id, x.class_id]);
    const pd = await pool.query('SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE student_id=$1 AND term_id=$2', [x.student_id, x.term_id]);
    const sch = await pool.query('SELECT name,address,phone FROM schools WHERE id=$1', [s]);
    res.json({ payment: x, billed: Number(b.rows[0].billed), paid: Number(pd.rows[0].paid), school: sch.rows[0] });
  }));
};
