module.exports = (app, pool, auth, only, wrap) => {
  const admin = [auth, only('school_admin')];
  const staff = [auth, only('school_admin', 'teacher')];
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  const clean = (v, max) => {
    if (v === undefined || v === null) return null;
    v = String(v).trim();
    return v === '' ? null : v.slice(0, max || 300);
  };

  async function canClass(req, class_id) {
    if (!isId(class_id)) return false;
    const s = req.user.school_id;
    if (!(await pool.query('SELECT 1 FROM classes WHERE id=$1 AND school_id=$2', [class_id, s])).rowCount) return false;
    if (req.user.role === 'school_admin') return true;
    return (await pool.query(
      'SELECT 1 FROM teacher_assignments WHERE teacher_id=$1 AND class_id=$2 AND school_id=$3 LIMIT 1',
      [req.user.id, class_id, s])).rowCount > 0;
  }

  // ----- school details + logo -----
  app.get('/api/school/profile', ...admin, wrap(async (req, res) => {
    const r = await pool.query('SELECT name,address,phone,motto,logo_url FROM schools WHERE id=$1', [req.user.school_id]);
    res.json(r.rows[0]);
  }));

  app.put('/api/school/profile', ...admin, wrap(async (req, res) => {
    const b = req.body, s = req.user.school_id;
    const logo = typeof b.logo_url === 'string' && /^data:image\/(png|jpeg);base64,/.test(b.logo_url) ? b.logo_url : null;
    if (logo && logo.length > 350000) return res.status(400).json({ error: 'Logo is too large' });
    await pool.query('UPDATE schools SET address=$1, phone=$2, motto=$3 WHERE id=$4',
      [clean(b.address, 200), clean(b.phone, 50), clean(b.motto, 120), s]);
    if (b.remove_logo) await pool.query('UPDATE schools SET logo_url=NULL WHERE id=$1', [s]);
    else if (logo) await pool.query('UPDATE schools SET logo_url=$1 WHERE id=$2', [logo, s]);
    res.json({ ok: true });
  }));

  // ----- remarks -----
  app.get('/api/remarks', ...staff, wrap(async (req, res) => {
    const { class_id, term_id } = req.query;
    if (!isId(term_id) || !(await canClass(req, class_id))) return res.status(403).json({ error: 'Not allowed for this class' });
    const r = await pool.query(
      `SELECT s.id AS student_id, s.full_name, s.admission_no, rr.teacher_remark, rr.principal_remark
       FROM students s
       LEFT JOIN result_remarks rr ON rr.student_id=s.id AND rr.term_id=$3
       WHERE s.school_id=$1 AND s.class_id=$2 AND s.is_active=true ORDER BY s.full_name`,
      [req.user.school_id, class_id, term_id]);
    res.json(r.rows);
  }));

  app.post('/api/remarks', ...staff, wrap(async (req, res) => {
    const { class_id, term_id } = req.body;
    const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
    const s = req.user.school_id;
    if (!(await canClass(req, class_id))) return res.status(403).json({ error: 'Not allowed for this class' });
    if (!isId(term_id) || !(await pool.query('SELECT 1 FROM terms WHERE id=$1 AND school_id=$2', [term_id, s])).rowCount)
      return res.status(400).json({ error: 'Pick a term' });
    if (!rows.length || rows.length > 500) return res.status(400).json({ error: 'Nothing to save' });

    const valid = await pool.query('SELECT id FROM students WHERE school_id=$1 AND class_id=$2', [s, class_id]);
    const ok = new Set(valid.rows.map((r) => r.id));
    const sid = [], tr = [], pr = [];
    for (const r of rows) {
      if (!r || !ok.has(r.student_id)) continue;
      sid.push(r.student_id); tr.push(clean(r.teacher_remark)); pr.push(clean(r.principal_remark));
    }
    if (!sid.length) return res.status(400).json({ error: 'No valid rows' });

    const ins = `INSERT INTO result_remarks (school_id,student_id,term_id,teacher_remark,principal_remark)
                 SELECT $1, x.sid, $2, x.tr, x.pr FROM unnest($3::uuid[], $4::text[], $5::text[]) AS x(sid,tr,pr)
                 ON CONFLICT (student_id,term_id) DO UPDATE SET `;
    if (req.user.role === 'school_admin')
      await pool.query(ins + 'teacher_remark=EXCLUDED.teacher_remark, principal_remark=EXCLUDED.principal_remark', [s, term_id, sid, tr, pr]);
    else
      await pool.query(ins + 'teacher_remark=EXCLUDED.teacher_remark', [s, term_id, sid, tr, tr.map(() => null)]);
    res.json({ saved: sid.length });
  }));
};
