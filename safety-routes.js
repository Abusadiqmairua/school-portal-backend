module.exports = (app, pool, auth, only, wrap) => {
  const admin = [auth, only('school_admin')];
  const SKIP = /^\/api\/(login|me|audit|backup|export|public|staff-list|parent)(\/|$)/;
  const n = (v) => (v == null ? '' : String(v).slice(0, 80));
  const cnt = (v) => (Array.isArray(v) ? v.length : 0);

  const RULES = [
    [/^POST \/api\/scores$/, (b) => ['Entered scores', cnt(b.rows) + ' student(s)']],
    [/^POST \/api\/attendance$/, (b) => ['Recorded attendance', n(b.date)]],
    [/^POST \/api\/remarks$/, () => ['Saved remarks', '']],
    [/^POST \/api\/students\/bulk$/, (b) => ['Bulk uploaded students', cnt(b.rows) + ' row(s)']],
    [/^POST \/api\/students$/, (b) => ['Registered a student', n(b.full_name)]],
    [/^PUT \/api\/students\/[^/]+\/photo$/, () => ['Changed a student photo', '']],
    [/^PUT \/api\/students\/[^/]+$/, (b) => ['Edited a student', n(b.full_name)]],
    [/^DELETE \/api\/students\//, () => ['Deleted a student', '']],
    [/^POST \/api\/fees\/payments$/, (b) => ['Recorded a payment', 'N' + n(b.amount)]],
    [/^DELETE \/api\/fees\/payments\//, () => ['Deleted a payment', '']],
    [/^POST \/api\/fees\/structures$/, (b) => ['Added a fee', n(b.name) + ' N' + n(b.amount)]],
    [/^DELETE \/api\/fees\/structures\//, () => ['Deleted a fee', '']],
    [/^PUT \/api\/terms\/[^/]+\/lock$/, (b) => [b.locked ? 'Locked a term' : 'Unlocked a term', '']],
    [/^POST \/api\/promote$/, (b) => ['Promoted students', cnt(b.promote_ids) + ' promoted, ' + cnt(b.repeat_ids) + ' repeating']],
    [/^POST \/api\/users$/, (b) => ['Added staff', n(b.full_name) + ' (' + n(b.role) + ')']],
    [/^PUT \/api\/users\/[^/]+\/password$/, () => ['Reset a staff password', '']],
    [/^PUT \/api\/users\/[^/]+\/active$/, (b) => [b.active ? 'Switched a staff account on' : 'Switched a staff account off', '']],
    [/^PUT \/api\/users\/[^/]+\/staff-id$/, () => ['Set a Staff ID', '']],
    [/^POST \/api\/parents\/create$/, () => ['Created parent login(s)', '']],
    [/^POST \/api\/parents\/reset$/, () => ['Reset a parent password', '']],
    [/^PUT \/api\/school\/portal$/, () => ['Changed portal settings', '']],
    [/^PUT \/api\/grading$/, () => ['Changed the grading scale', '']],
    [/^PUT \/api\/school\/scoring$/, (b) => ['Changed score entry rule', b.restrict_scores ? 'Only assigned teachers' : 'Any teacher']],
    [/^PUT \/api\/school\/profile$/, () => ['Changed school details', '']],
    [/^PUT \/api\/school\/settings$/, () => ['Changed admission number prefix', '']],
    [/^PUT \/api\/letter\/template$/, () => ['Changed admission letter wording', '']],
    [/^POST \/api\/assignments$/, () => ['Assigned a teacher', '']],
    [/^DELETE \/api\/assignments\//, () => ['Removed a teacher assignment', '']],
    [/^PUT \/api\/class-teachers\//, () => ['Set a class teacher', '']],
    [/^POST \/api\/(sections|classes|subjects|sessions|terms)$/, (b, m) => ['Added ' + m[1].replace(/s$/, ''), n(b.name)]],
    [/^DELETE \/api\/setup\/([a-z]+)\//, (b, m) => ['Deleted ' + m[1].replace(/s$/, ''), '']],
  ];
  function describe(method, p, b) {
    const k = method + ' ' + p;
    for (const [re, fn] of RULES) {
      const m = re.exec(k);
      if (m) return fn(b, m);
    }
    return ['Changed data', k];
  }

  // records every successful change made by a logged-in user
  app.use('/api', (req, res, next) => {
    if (!['POST', 'PUT', 'DELETE'].includes(req.method)) return next();
    const p = req.originalUrl.split('?')[0];
    res.on('finish', () => {
      try {
        if (res.statusCode >= 400 || !req.user || !req.user.school_id || SKIP.test(p)) return;
        const a = describe(req.method, p, req.body || {});
        pool.query(
          'INSERT INTO audit_log (school_id,user_id,user_name,role,action,detail) VALUES ($1,$2,$3,$4,$5,$6)',
          [req.user.school_id, req.user.id, req.user.name, req.user.role, a[0], a[1]]
        ).catch((e) => console.error('audit:', e.message));
      } catch (e) { console.error('audit:', e.message); }
    });
    next();
  });

  app.get('/api/audit', ...admin, wrap(async (req, res) => {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 300);
    const r = await pool.query(
      `SELECT user_name,role,action,detail,to_char(created_at AT TIME ZONE 'Africa/Lagos','DD Mon YYYY HH24:MI') AS at
       FROM audit_log WHERE school_id=$1 ORDER BY created_at DESC LIMIT $2`, [req.user.school_id, limit]);
    res.json(r.rows);
  }));

  const stamp = () => new Date().toISOString().slice(0, 10);
  const codeOf = async (s) => (await pool.query('SELECT code FROM schools WHERE id=$1', [s])).rows[0].code;

  app.get('/api/backup', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id;
    const photos = req.query.photos === '1';
    const tables = ['sections', 'classes', 'subjects', 'sessions', 'terms', 'grading_scales', 'guardians', 'students',
      'enrollments', 'scores', 'attendance', 'result_remarks', 'fee_structures', 'payments', 'teacher_assignments'];
    const data = { exported_at: new Date().toISOString() };
    const sch = (await pool.query('SELECT * FROM schools WHERE id=$1', [s])).rows[0];
    if (!photos) delete sch.logo_url;
    data.school = sch;
    for (const t of tables) {
      const rows = (await pool.query(`SELECT * FROM ${t} WHERE school_id=$1`, [s])).rows;
      if (t === 'students' && !photos) rows.forEach((r) => { delete r.photo_url; });
      data[t] = rows;
    }
    data.users = (await pool.query(
      'SELECT id,full_name,email,phone,staff_id,role,is_active,guardian_id FROM users WHERE school_id=$1', [s])).rows;
    data.audit_log = (await pool.query('SELECT * FROM audit_log WHERE school_id=$1 ORDER BY id DESC LIMIT 1000', [s])).rows;
    res.set('Content-Disposition', 'attachment; filename="backup-' + (await codeOf(s)) + '-' + stamp() + '.json"');
    res.json(data);
  }));

  const csv = (rows) => {
    if (!rows.length) return '\uFEFF';
    const keys = Object.keys(rows[0]);
    const cell = (v) => (v == null ? '' : '"' + String(v).replace(/"/g, '""') + '"');
    return '\uFEFF' + [keys.map(cell).join(',')].concat(rows.map((r) => keys.map((k) => cell(r[k])).join(','))).join('\r\n');
  };
  const EXPORTS = {
    students: `SELECT s.admission_no AS "Admission No", s.full_name AS "Name", s.gender AS "Gender",
        to_char(s.date_of_birth,'YYYY-MM-DD') AS "Date of Birth", c.name AS "Class", c.stream AS "Stream",
        g.full_name AS "Guardian", g.phone AS "Guardian Phone", s.is_active AS "Active"
      FROM students s LEFT JOIN classes c ON c.id=s.class_id LEFT JOIN guardians g ON g.id=s.guardian_id
      WHERE s.school_id=$1 ORDER BY s.full_name`,
    payments: `SELECT 'R-'||lpad(p.receipt_no::text,6,'0') AS "Receipt", to_char(p.paid_on,'YYYY-MM-DD') AS "Date",
        s.admission_no AS "Admission No", s.full_name AS "Student", se.name AS "Session", t.name AS "Term",
        p.amount AS "Amount", p.method AS "Method", p.note AS "Note"
      FROM payments p JOIN students s ON s.id=p.student_id JOIN terms t ON t.id=p.term_id JOIN sessions se ON se.id=t.session_id
      WHERE p.school_id=$1 ORDER BY p.created_at`,
    scores: `SELECT se.name AS "Session", t.name AS "Term", c.name AS "Class", s.admission_no AS "Admission No",
        s.full_name AS "Student", b.name AS "Subject", sc.ca AS "CA", sc.exam AS "Exam", (sc.ca+sc.exam) AS "Total"
      FROM scores sc JOIN students s ON s.id=sc.student_id LEFT JOIN classes c ON c.id=s.class_id
      JOIN subjects b ON b.id=sc.subject_id JOIN terms t ON t.id=sc.term_id JOIN sessions se ON se.id=t.session_id
      WHERE sc.school_id=$1 ORDER BY se.name, t.name, c.name, s.full_name, b.name`,
  };
  app.get('/api/export/:what', ...admin, wrap(async (req, res) => {
    const q = EXPORTS[req.params.what];
    if (!q) return res.status(404).json({ error: 'Unknown export' });
    const s = req.user.school_id;
    const rows = (await pool.query(q, [s])).rows;
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="' + req.params.what + '-' + (await codeOf(s)) + '-' + stamp() + '.csv"',
    }).send(csv(rows));
  }));
};
