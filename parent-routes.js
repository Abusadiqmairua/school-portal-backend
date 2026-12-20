const { getAssessments, valuesOf } = require('./assess-lib');
module.exports = (app, pool, auth, only, wrap) => {
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  const NEXT = { 'first term': 'Second Term', 'second term': 'Third Term' };
  const MEM = `(SELECT s2.id FROM students s2
     LEFT JOIN enrollments e ON e.student_id=s2.id AND e.session_id=$3
     WHERE s2.school_id=$1 AND COALESCE(e.class_id,s2.class_id)=$2 AND (s2.is_active=true OR e.id IS NOT NULL))`;

  const portalOn = async (req, res, next) => {
    try {
      const r = await pool.query('SELECT parent_portal_enabled FROM schools WHERE id=$1', [req.user.school_id]);
      if (!r.rows[0] || r.rows[0].parent_portal_enabled === false)
        return res.status(403).json({ error: 'The parent portal is switched off for this school' });
      next();
    } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
  };
  const P = [auth, only('parent'), portalOn];

  async function myChild(req, id) {
    if (!isId(id) || !req.user.guardian_id) return null;
    const r = await pool.query(
      `SELECT id,admission_no,full_name,gender,photo_url,class_id,to_char(date_of_birth,'DD Mon YYYY') AS dob
       FROM students WHERE id=$1 AND school_id=$2 AND guardian_id=$3`,
      [id, req.user.school_id, req.user.guardian_id]);
    return r.rows[0] || null;
  }
  async function termOf(req, id) {
    if (!isId(id)) return null;
    const r = await pool.query(
      `SELECT t.id,t.name,t.session_id,t.is_locked,se.name AS session_name,
              to_char(t.resumption_date,'DD Mon, YYYY') AS resumption_date,t.next_term_fee
       FROM terms t JOIN sessions se ON se.id=t.session_id WHERE t.id=$1 AND t.school_id=$2`,
      [id, req.user.school_id]);
    return r.rows[0] || null;
  }
  async function classFor(studentId, sessionId, fallback) {
    const e = await pool.query('SELECT class_id FROM enrollments WHERE student_id=$1 AND session_id=$2', [studentId, sessionId]);
    return e.rowCount ? e.rows[0].class_id : fallback;
  }
  async function feeInfo(s, studentId, classId, termId) {
    const items = await pool.query(
      `SELECT name,amount FROM fee_structures
       WHERE school_id=$1 AND term_id=$2 AND (class_id IS NULL OR class_id=$3) ORDER BY name`,
      [s, termId, classId]);
    const pays = await pool.query(
      `SELECT receipt_no,amount,method,to_char(paid_on,'DD Mon YYYY') AS paid_on FROM payments
       WHERE student_id=$1 AND term_id=$2 AND school_id=$3 ORDER BY created_at`,
      [studentId, termId, s]);
    const billed = items.rows.reduce((a, x) => a + Number(x.amount), 0);
    const paid = pays.rows.reduce((a, x) => a + Number(x.amount), 0);
    return {
      items: items.rows.map((x) => ({ name: x.name, amount: Number(x.amount) })),
      payments: pays.rows.map((x) => ({ receipt_no: x.receipt_no, amount: Number(x.amount), method: x.method, paid_on: x.paid_on })),
      billed, paid, balance: billed - paid,
    };
  }
  async function arrears(s, st, term) {
    const ts = await pool.query(
      'SELECT t.id,t.name,t.session_id,se.name AS session_name FROM terms t JOIN sessions se ON se.id=t.session_id WHERE t.school_id=$1', [s]);
    let total = 0;
    for (const t of ts.rows) {
      const earlier = t.session_name < term.session_name || (t.session_name === term.session_name && t.name < term.name);
      if (!earlier) continue;
      const cid = await classFor(st.id, t.session_id, st.class_id);
      const f = await feeInfo(s, st.id, cid, t.id);
      total += Math.max(f.balance, 0);
    }
    return total;
  }

  app.get('/api/parent/children', ...P, wrap(async (req, res) => {
    const s = req.user.school_id;
    const [kids, terms, sch] = await Promise.all([
      pool.query(
        `SELECT st.id,st.full_name,st.admission_no,st.photo_url,c.name AS class_name,c.stream
         FROM students st LEFT JOIN classes c ON c.id=st.class_id
         WHERE st.school_id=$1 AND st.guardian_id=$2 ORDER BY st.full_name`, [s, req.user.guardian_id]),
      pool.query(
        `SELECT t.id,t.name,t.is_current,t.is_locked,se.name AS session_name
         FROM terms t JOIN sessions se ON se.id=t.session_id WHERE t.school_id=$1 ORDER BY se.name DESC, t.name`, [s]),
      pool.query('SELECT name,logo_url,bank_name,bank_account_name,bank_account_no FROM schools WHERE id=$1', [s]),
    ]);
    const x = sch.rows[0];
    const bank = x.bank_name && x.bank_account_name && x.bank_account_no
      ? { bank_name: x.bank_name, account_name: x.bank_account_name, account_no: x.bank_account_no } : null;
    res.json({ school: { name: x.name, logo_url: x.logo_url }, children: kids.rows, terms: terms.rows, bank });
  }));

  app.get('/api/parent/fees', ...P, wrap(async (req, res) => {
    const s = req.user.school_id;
    const st = await myChild(req, req.query.student_id);
    const term = await termOf(req, req.query.term_id);
    if (!st || !term) return res.status(404).json({ error: 'Not found' });
    const cid = await classFor(st.id, term.session_id, st.class_id);
    res.json(await feeInfo(s, st.id, cid, term.id));
  }));

  app.get('/api/parent/attendance', ...P, wrap(async (req, res) => {
    const s = req.user.school_id;
    const st = await myChild(req, req.query.student_id);
    const term = await termOf(req, req.query.term_id);
    if (!st || !term) return res.status(404).json({ error: 'Not found' });
    const cid = await classFor(st.id, term.session_id, st.class_id);
    const a = await pool.query(
      `SELECT COUNT(*) FILTER (WHERE status='present') AS present, COUNT(*) FILTER (WHERE status='absent') AS absent,
              COUNT(*) FILTER (WHERE status='late') AS late, COUNT(*) FILTER (WHERE status='excused') AS excused
       FROM attendance WHERE student_id=$1 AND term_id=$2 AND school_id=$3`, [st.id, term.id, s]);
    const d = await pool.query(
      `SELECT COUNT(DISTINCT a.att_date) AS days FROM attendance a
       WHERE a.school_id=$1 AND a.term_id=$4 AND a.student_id IN ${MEM}`, [s, cid, term.session_id, term.id]);
    const x = a.rows[0];
    res.json({ days: Number(d.rows[0].days), present: Number(x.present), absent: Number(x.absent), late: Number(x.late), excused: Number(x.excused) });
  }));

  app.get('/api/parent/result', ...P, wrap(async (req, res) => {
    const s = req.user.school_id;
    const st = await myChild(req, req.query.student_id);
    const term = await termOf(req, req.query.term_id);
    if (!st || !term) return res.status(404).json({ error: 'Not found' });
    if (!term.is_locked) return res.json({ status: 'not_released' });
    const classId = await classFor(st.id, term.session_id, st.class_id);
    if (!classId) return res.json({ status: 'no_class' });

    const set = (await pool.query('SELECT withhold_unpaid,block_arrears FROM schools WHERE id=$1', [s])).rows[0];
    if (set.withhold_unpaid) {
      const f = await feeInfo(s, st.id, classId, term.id);
      if (f.balance > 0) return res.json({ status: 'withheld', reason: 'fees', balance: f.balance });
    }
    if (set.block_arrears) {
      const ar = await arrears(s, st, term);
      if (ar > 0) return res.json({ status: 'withheld', reason: 'arrears', balance: ar });
    }

    const m4 = [s, classId, term.session_id, term.id];
    const m3 = [s, classId, term.session_id];
    const [sch, cls, cnt, sco, gr, att, days, rem] = await Promise.all([
      pool.query('SELECT name,address,phone,motto,logo_url FROM schools WHERE id=$1', [s]),
      pool.query(
        `SELECT c.name,c.stream,sec.name AS section_name,u.full_name AS teacher_name
         FROM classes c LEFT JOIN sections sec ON sec.id=c.section_id LEFT JOIN users u ON u.id=c.class_teacher_id
         WHERE c.id=$1 AND c.school_id=$2`, [classId, s]),
      pool.query(`SELECT COUNT(*) AS n FROM students WHERE id IN ${MEM}`, m3),
      pool.query(
        `SELECT sc.student_id,sc.subject_id,sc.ca,sc.exam,sc.parts,b.name AS subject_name
         FROM scores sc JOIN subjects b ON b.id=sc.subject_id
         WHERE sc.school_id=$1 AND sc.term_id=$4 AND sc.student_id IN ${MEM}`, m4),
      pool.query('SELECT grade,min_score,max_score,remark FROM grading_scales WHERE school_id=$1 ORDER BY min_score DESC', [s]),
      pool.query(
        `SELECT COUNT(*) FILTER (WHERE status='present') AS present, COUNT(*) FILTER (WHERE status='absent') AS absent,
                COUNT(*) FILTER (WHERE status='late') AS late, COUNT(*) FILTER (WHERE status='excused') AS excused
         FROM attendance WHERE student_id=$1 AND term_id=$2 AND school_id=$3`, [st.id, term.id, s]),
      pool.query(
        `SELECT COUNT(DISTINCT a.att_date) AS days FROM attendance a
         WHERE a.school_id=$1 AND a.term_id=$4 AND a.student_id IN ${MEM}`, m4),
      pool.query('SELECT teacher_remark,principal_remark FROM result_remarks WHERE student_id=$1 AND term_id=$2', [st.id, term.id]),
    ]);

    const A = await getAssessments(pool, s);
    const names = {}, by = {};
    sco.rows.forEach((r) => {
      names[r.subject_id] = r.subject_name;
      (by[r.student_id] = by[r.student_id] || {})[r.subject_id] = { ca: Number(r.ca), exam: Number(r.exam), total: Number(r.ca) + Number(r.exam) };
    });
    const mine = by[st.id] || {};
    const m = {};
    let total = 0, n = 0;
    Object.keys(mine).forEach((sub) => {
      const all = Object.values(by).map((x) => x[sub]).filter(Boolean).map((x) => x.total);
      m[sub] = Object.assign({}, mine[sub], { pos: 1 + all.filter((t) => t > mine[sub].total).length });
      total += mine[sub].total; n++;
    });
    const totals = Object.values(by).map((x) => Object.values(x).reduce((a, b) => a + b.total, 0));
    const pos = n ? 1 + totals.filter((t) => t > total).length : null;

    let next = null;
    const nn = NEXT[String(term.name || '').toLowerCase().trim()];
    if (nn) {
      const nt = await pool.query(
        'SELECT id,name FROM terms WHERE school_id=$1 AND session_id=$2 AND lower(name)=lower($3) LIMIT 1', [s, term.session_id, nn]);
      if (nt.rowCount) {
        const f = await pool.query(
          `SELECT COALESCE(SUM(amount),0) AS total FROM fee_structures
           WHERE school_id=$1 AND term_id=$2 AND (class_id IS NULL OR class_id=$3)`, [s, nt.rows[0].id, classId]);
        next = { name: nt.rows[0].name, fees: Number(f.rows[0].total) };
      }
    }
    const a = att.rows[0];
    const rm = rem.rows[0] || {};
    res.json({
      status: 'ok',
      D: {
        assessments: A, school: sch.rows[0], cls: cls.rows[0],
        term: { name: term.name, session_name: term.session_name, resumption_date: term.resumption_date, next_term_fee: term.next_term_fee },
        next, class_size: Number(cnt.rows[0].n),
        subjects: Object.keys(names).map((id) => ({ id, name: names[id] })).sort((x, y) => x.name.localeCompare(y.name)),
        grading: gr.rows,
        attendance: { [st.id]: { present: Number(a.present), absent: Number(a.absent), late: Number(a.late), excused: Number(a.excused) } },
        days: Number(days.rows[0].days),
        remarks: { [st.id]: { teacher: rm.teacher_remark || null, principal: rm.principal_remark || null } },
      },
      child: Object.assign({}, st, { m, n, total, avg: n ? total / n : null, pos }),
    });
  }));
};
