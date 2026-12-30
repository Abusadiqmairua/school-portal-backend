module.exports = (app, pool, auth, only, wrap) => {
  const admin = [auth, only('school_admin')];
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  const clean = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim());
  const dt = (v) => { v = clean(v); return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null; };
  const pad = (n) => String(n).padStart(4, '0');

  // first/middle/last fill in full_name. A request with only full_name still works.
  const names = (b) => {
    const first = clean(b.first_name), middle = clean(b.middle_name), last = clean(b.last_name);
    const parts = !!(first || middle || last);
    return {
      parts, first, middle, last,
      full: parts ? [first, middle, last].filter(Boolean).join(' ') : clean(b.full_name),
      incomplete: parts && (!first || !last),
    };
  };

  const classOk = async (id, s) => {
    if (!id) return true;
    return (await pool.query('SELECT 1 FROM classes WHERE id=$1 AND school_id=$2', [id, s])).rowCount > 0;
  };
  const fail = (e, res) => {
    if (e.code === '23505') return res.status(400).json({ error: 'Admission number already exists' });
    if (e.code === '22007' || e.code === '22008') return res.status(400).json({ error: 'Invalid date' });
    if (e.code === '22P02') return res.status(400).json({ error: 'Bad request' });
    throw e;
  };

  // Admission number = BASE/YEAR/0001. Year = admission year. Counter continues across years.
  async function baseOf(s) {
    const r = await pool.query('SELECT code, admission_prefix FROM schools WHERE id=$1', [s]);
    const x = r.rows[0];
    let b = (x.admission_prefix || '').trim();
    b = b.replace(/\/?\d{4}\/?$/, '').replace(/\/+$/, '');
    return b || x.code.toUpperCase();
  }
  async function nextNum(s, base) {
    const r = await pool.query('SELECT admission_no FROM students WHERE school_id=$1 AND starts_with(admission_no,$2)', [s, base + '/']);
    let max = 0;
    const re = /^\d{4}\/(\d+)$/;
    r.rows.forEach((x) => {
      const m = re.exec(x.admission_no.slice(base.length + 1));
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return max + 1;
  }
  const makeNo = (base, year, n) => base + '/' + year + '/' + pad(n);
  const yearOf = (d) => (d ? d.slice(0, 4) : String(new Date().getFullYear()));

  async function guardianId(s, g) {
    if (!g) return null;
    const name = clean(g.full_name), phone = clean(g.phone), wa = clean(g.whatsapp);
    if (isId(g.id)) {
      const ok = await pool.query('SELECT 1 FROM guardians WHERE id=$1 AND school_id=$2', [g.id, s]);
      if (ok.rowCount) {
        if (name) await pool.query(
          'UPDATE guardians SET full_name=$1, phone=COALESCE($2,phone), whatsapp=COALESCE($3,whatsapp) WHERE id=$4 AND school_id=$5',
          [name, phone, wa, g.id, s]);
        return g.id;
      }
    }
    if (!name) return null;
    if (phone) {
      const f = await pool.query('SELECT id FROM guardians WHERE school_id=$1 AND phone=$2 LIMIT 1', [s, phone]);
      if (f.rowCount) return f.rows[0].id;
    }
    const r = await pool.query('INSERT INTO guardians (school_id,full_name,phone,whatsapp) VALUES ($1,$2,$3,$4) RETURNING id', [s, name, phone, wa]);
    return r.rows[0].id;
  }

  // ----- settings -----
  app.get('/api/school/settings', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id;
    const r = await pool.query('SELECT admission_prefix FROM schools WHERE id=$1', [s]);
    res.json({ admission_prefix: r.rows[0].admission_prefix || '', current: await baseOf(s) });
  }));
  app.put('/api/school/settings', ...admin, wrap(async (req, res) => {
    await pool.query('UPDATE schools SET admission_prefix=$1 WHERE id=$2', [clean(req.body.admission_prefix), req.user.school_id]);
    res.json({ ok: true });
  }));

  app.get('/api/students/next-no', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id;
    const base = await baseOf(s);
    res.json({ admission_no: makeNo(base, yearOf(dt(req.query.date)), await nextNum(s, base)) });
  }));

  app.get('/api/guardians', ...admin, wrap(async (req, res) => {
    const q = clean(req.query.q);
    if (!q) return res.json([]);
    const r = await pool.query(
      'SELECT id,full_name,phone,whatsapp FROM guardians WHERE school_id=$1 AND (full_name ILIKE $2 OR phone ILIKE $2) ORDER BY full_name LIMIT 20',
      [req.user.school_id, '%' + q + '%']);
    res.json(r.rows);
  }));

  // ----- students -----
  app.get('/api/students', auth, only('school_admin', 'teacher'), wrap(async (req, res) => {
    const p = [req.user.school_id];
    let w = 's.school_id=$1';
    if (req.query.class_id) { p.push(req.query.class_id); w += ` AND s.class_id=$${p.length}`; }
    if (req.query.q) { p.push('%' + req.query.q + '%'); w += ` AND (s.full_name ILIKE $${p.length} OR s.admission_no ILIKE $${p.length})`; }
    try {
      const r = await pool.query(
        `SELECT s.id, s.admission_no, s.full_name, s.first_name, s.middle_name, s.last_name, s.gender, to_char(s.date_of_birth,'YYYY-MM-DD') AS date_of_birth,
                s.religion, s.mother_tongue, to_char(s.admission_date,'YYYY-MM-DD') AS admission_date,
                s.class_id, c.name AS class_name, c.stream,
                s.guardian_id, s.guardian_relationship, g.full_name AS guardian_name, g.phone AS guardian_phone, g.whatsapp AS guardian_whatsapp
         FROM students s
         LEFT JOIN classes c ON c.id=s.class_id
         LEFT JOIN guardians g ON g.id=s.guardian_id
         WHERE ${w} ORDER BY s.full_name LIMIT 500`, p);
      res.json(r.rows);
    } catch (e) { fail(e, res); }
  }));

  app.post('/api/students', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id, b = req.body;
    const n = names(b);
    if (n.incomplete) return res.status(400).json({ error: 'First and last name required' });
    if (!n.full) return res.status(400).json({ error: 'Name required' });
    if (!(await classOk(clean(b.class_id), s))) return res.status(400).json({ error: 'Bad class' });
    let no = clean(b.admission_no);
    if (!no) { const base = await baseOf(s); no = makeNo(base, yearOf(dt(b.admission_date)), await nextNum(s, base)); }
    try {
      const gid = await guardianId(s, b.guardian);
      const rel = b.guardian ? clean(b.guardian.relationship) : null;
      const r = await pool.query(
        `INSERT INTO students (school_id,admission_no,full_name,gender,date_of_birth,class_id,religion,mother_tongue,admission_date,guardian_id,guardian_relationship,first_name,middle_name,last_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,COALESCE($9::date,CURRENT_DATE),$10,$11,$12,$13,$14) RETURNING id`,
        [s, no, n.full, clean(b.gender), dt(b.date_of_birth), clean(b.class_id), clean(b.religion), clean(b.mother_tongue), dt(b.admission_date), gid, rel, n.first, n.middle, n.last]);
      res.json(r.rows[0]);
    } catch (e) { fail(e, res); }
  }));

  app.put('/api/students/:id', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id, b = req.body;
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    const n = names(b);
    if (n.incomplete) return res.status(400).json({ error: 'First and last name required' });
    if (!clean(b.admission_no) || !n.full) return res.status(400).json({ error: 'Name and admission number required' });
    if (!(await classOk(clean(b.class_id), s))) return res.status(400).json({ error: 'Bad class' });
    try {
      let gid = null, rel = null;
      if (b.guardian && (clean(b.guardian.full_name) || isId(b.guardian.id))) {
        gid = await guardianId(s, b.guardian);
        rel = clean(b.guardian.relationship);
      }
      // Without name parts, keep the saved parts only if the full name did not change
      await pool.query(
        `UPDATE students SET admission_no=$1, full_name=$2, gender=$3, date_of_birth=$4, class_id=$5,
           religion=$6, mother_tongue=$7, admission_date=COALESCE($8::date,admission_date),
           guardian_id=COALESCE($9,guardian_id), guardian_relationship=COALESCE($10,guardian_relationship),
           first_name=CASE WHEN $13::boolean THEN $14::text WHEN full_name=$17::text THEN first_name END,
           middle_name=CASE WHEN $13::boolean THEN $15::text WHEN full_name=$17::text THEN middle_name END,
           last_name=CASE WHEN $13::boolean THEN $16::text WHEN full_name=$17::text THEN last_name END
         WHERE id=$11 AND school_id=$12`,
        [clean(b.admission_no), n.full, clean(b.gender), dt(b.date_of_birth), clean(b.class_id),
         clean(b.religion), clean(b.mother_tongue), dt(b.admission_date), gid, rel, req.params.id, s,
         n.parts, n.first, n.middle, n.last, n.full]);
      res.json({ ok: true });
    } catch (e) { fail(e, res); }
  }));

  app.delete('/api/students/:id', ...admin, wrap(async (req, res) => {
    try {
      await pool.query('DELETE FROM students WHERE id=$1 AND school_id=$2', [req.params.id, req.user.school_id]);
      res.json({ ok: true });
    } catch (e) { fail(e, res); }
  }));

  app.post('/api/students/bulk', ...admin, wrap(async (req, res) => {
    const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
    if (!rows.length || rows.length > 1000) return res.status(400).json({ error: 'Send 1 to 1000 students at a time' });
    const s = req.user.school_id;
    const cl = await pool.query('SELECT id,name,stream FROM classes WHERE school_id=$1', [s]);
    const map = {};
    cl.rows.forEach((c) => {
      const n = c.name.toLowerCase().trim();
      if (c.stream) map[n + ' - ' + c.stream.toLowerCase().trim()] = c.id;
      if (!map[n]) map[n] = c.id;
    });
    const base = await baseOf(s);
    const year = yearOf(null);
    let n = await nextNum(s, base);
    let added = 0, skipped = 0;
    const errors = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] || {};
      const nm = names(r);
      if (nm.incomplete) { errors.push('Row ' + (i + 2) + ': first and last name required'); continue; }
      if (!nm.full) { errors.push('Row ' + (i + 2) + ': name missing'); continue; }
      const cn = clean(r.class);
      let cid = null;
      if (cn) {
        cid = map[cn.toLowerCase()] || null;
        if (!cid) { errors.push('Row ' + (i + 2) + ': class "' + cn + '" not found'); continue; }
      }
      try {
        const supplied = clean(r.admission_no);
        const no = supplied || makeNo(base, year, n++);
        const gname = clean(r.guardian_name);
        const gid = gname ? await guardianId(s, { full_name: gname, phone: r.guardian_phone }) : null;
        const q = await pool.query(
          `INSERT INTO students (school_id,admission_no,full_name,gender,date_of_birth,class_id,guardian_id,guardian_relationship,admission_date,first_name,middle_name,last_name)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,CURRENT_DATE,$9,$10,$11) ON CONFLICT (school_id,admission_no) DO NOTHING`,
          [s, no, nm.full, clean(r.gender), dt(r.date_of_birth), cid, gid, clean(r.relationship), nm.first, nm.middle, nm.last]);
        if (q.rowCount) added++; else skipped++;
      } catch (e) { errors.push('Row ' + (i + 2) + ': invalid data'); }
    }
    res.json({ added, skipped, errors: errors.slice(0, 30) });
  }));
};
