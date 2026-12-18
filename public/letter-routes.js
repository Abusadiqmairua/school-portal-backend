module.exports = (app, pool, auth, only, wrap) => {
  const admin = [auth, only('school_admin')];
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);

  const DEFAULT =
    'We are pleased to inform you that {student} has been offered admission into {class} of {school} for the {session} session.\n\n' +
    'Admission Number: {admission_no}\n\n' +
    'Kindly find below the fees payable and our payment information. Please complete the payment and bring evidence of payment to the school office to confirm the admission.\n\n' +
    'We look forward to a fruitful relationship with you and your child. Congratulations!';

  async function build(s, ids) {
    const [sch, st, tm] = await Promise.all([
      pool.query(
        'SELECT name,address,phone,motto,logo_url,bank_name,bank_account_name,bank_account_no,admission_letter_text FROM schools WHERE id=$1', [s]),
      pool.query(
        `SELECT st.id,st.admission_no,st.full_name,st.gender,to_char(st.date_of_birth,'DD Mon YYYY') AS dob,
                to_char(st.admission_date,'DD Month YYYY') AS admission_date,st.photo_url,st.class_id,
                c.name AS class_name,c.stream,sec.name AS section_name,
                g.full_name AS guardian_name,g.phone AS guardian_phone,st.guardian_relationship
         FROM students st
         LEFT JOIN classes c ON c.id=st.class_id
         LEFT JOIN sections sec ON sec.id=c.section_id
         LEFT JOIN guardians g ON g.id=st.guardian_id
         WHERE st.school_id=$1 AND st.id=ANY($2::uuid[]) ORDER BY st.full_name`, [s, ids]),
      pool.query(
        `SELECT t.id,t.name,se.name AS session_name FROM terms t JOIN sessions se ON se.id=t.session_id
         WHERE t.school_id=$1 AND t.is_current=true LIMIT 1`, [s]),
    ]);
    const term = tm.rows[0] || null;
    let fees = [];
    if (term) {
      fees = (await pool.query(
        'SELECT class_id,name,amount FROM fee_structures WHERE school_id=$1 AND term_id=$2 ORDER BY name', [s, term.id])).rows;
    }
    const x = sch.rows[0];
    const bank = x.bank_name && x.bank_account_name && x.bank_account_no
      ? { bank_name: x.bank_name, account_name: x.bank_account_name, account_no: x.bank_account_no } : null;
    return {
      school: { name: x.name, address: x.address, phone: x.phone, motto: x.motto, logo_url: x.logo_url },
      bank,
      term: term ? { name: term.name, session_name: term.session_name } : null,
      template: x.admission_letter_text || DEFAULT,
      letters: st.rows.map((r) =>
        Object.assign({}, r, {
          fees: fees.filter((f) => !f.class_id || f.class_id === r.class_id).map((f) => ({ name: f.name, amount: Number(f.amount) })),
        })),
    };
  }

  app.get('/api/letter/student', ...admin, wrap(async (req, res) => {
    if (!isId(req.query.student_id)) return res.status(400).json({ error: 'Bad request' });
    const d = await build(req.user.school_id, [req.query.student_id]);
    if (!d.letters.length) return res.status(404).json({ error: 'Student not found' });
    res.json(d);
  }));

  app.get('/api/letter/class', ...admin, wrap(async (req, res) => {
    if (!isId(req.query.class_id)) return res.status(400).json({ error: 'Select a class' });
    const s = req.user.school_id;
    const r = await pool.query(
      'SELECT id FROM students WHERE school_id=$1 AND class_id=$2 AND is_active=true ORDER BY full_name LIMIT 300',
      [s, req.query.class_id]);
    if (!r.rowCount) return res.status(404).json({ error: 'No students in this class' });
    res.json(await build(s, r.rows.map((x) => x.id)));
  }));

  app.get('/api/letter/template', ...admin, wrap(async (req, res) => {
    const r = await pool.query('SELECT admission_letter_text FROM schools WHERE id=$1', [req.user.school_id]);
    res.json({ text: r.rows[0].admission_letter_text || '', default: DEFAULT });
  }));

  app.put('/api/letter/template', ...admin, wrap(async (req, res) => {
    const t = String(req.body.text || '').trim().slice(0, 3000);
    await pool.query('UPDATE schools SET admission_letter_text=$1 WHERE id=$2', [t || null, req.user.school_id]);
    res.json({ ok: true });
  }));
};
