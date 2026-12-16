module.exports = (app, pool, auth, only, wrap) => {
  const staff = [auth, only('school_admin', 'teacher')];
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const STATUS = ['present', 'absent', 'late', 'excused'];

  async function canClass(req, class_id) {
    if (!isId(class_id)) return false;
    const s = req.user.school_id;
    const c = await pool.query('SELECT 1 FROM classes WHERE id=$1 AND school_id=$2', [class_id, s]);
    if (!c.rowCount) return false;
    if (req.user.role === 'school_admin') return true;
    const a = await pool.query(
      'SELECT 1 FROM teacher_assignments WHERE teacher_id=$1 AND class_id=$2 AND school_id=$3 LIMIT 1',
      [req.user.id, class_id, s]);
    return a.rowCount > 0;
  }

  app.get('/api/attendance', ...staff, wrap(async (req, res) => {
    const { class_id, date } = req.query;
    if (!isDate(date)) return res.status(400).json({ error: 'Pick a date' });
    if (!(await canClass(req, class_id))) return res.status(403).json({ error: 'Not allowed for this class' });
    const r = await pool.query(
      `SELECT s.id AS student_id, s.admission_no, s.full_name, a.status
       FROM students s
       LEFT JOIN attendance a ON a.student_id=s.id AND a.att_date=$3
       WHERE s.school_id=$1 AND s.class_id=$2 AND s.is_active=true
       ORDER BY s.full_name`, [req.user.school_id, class_id, date]);
    res.json(r.rows);
  }));

  app.post('/api/attendance', ...staff, wrap(async (req, res) => {
    const { class_id, term_id, date } = req.body;
    const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
    const s = req.user.school_id;
    if (!isDate(date)) return res.status(400).json({ error: 'Pick a date' });
    if (!(await canClass(req, class_id))) return res.status(403).json({ error: 'Not allowed for this class' });
    if (!isId(term_id) || !(await pool.query('SELECT 1 FROM terms WHERE id=$1 AND school_id=$2', [term_id, s])).rowCount)
      return res.status(400).json({ error: 'Pick a term' });
    if (!rows.length || rows.length > 500) return res.status(400).json({ error: 'No students to save' });

    const valid = await pool.query('SELECT id FROM students WHERE school_id=$1 AND class_id=$2', [s, class_id]);
    const ok = new Set(valid.rows.map((r) => r.id));
    const sid = [], st = [];
    for (const r of rows) {
      if (!r || !ok.has(r.student_id) || !STATUS.includes(r.status)) continue;
      sid.push(r.student_id); st.push(r.status);
    }
    if (!sid.length) return res.status(400).json({ error: 'No valid rows' });
    await pool.query(
      `INSERT INTO attendance (school_id,student_id,term_id,att_date,status,recorded_by)
       SELECT $1, x.sid, $2, $3::date, x.st, $4 FROM unnest($5::uuid[], $6::text[]) AS x(sid,st)
       ON CONFLICT (student_id,att_date)
       DO UPDATE SET status=EXCLUDED.status, term_id=EXCLUDED.term_id, recorded_by=EXCLUDED.recorded_by`,
      [s, term_id, date, req.user.id, sid, st]);
    res.json({ saved: sid.length });
  }));

  app.get('/api/attendance/report', ...staff, wrap(async (req, res) => {
    const { class_id, term_id } = req.query;
    const s = req.user.school_id;
    if (!isId(term_id)) return res.status(400).json({ error: 'Pick a term' });
    if (!(await canClass(req, class_id))) return res.status(403).json({ error: 'Not allowed for this class' });
    const r = await pool.query(
      `SELECT s.id AS student_id, s.admission_no, s.full_name,
        COUNT(*) FILTER (WHERE a.status='present') AS present,
        COUNT(*) FILTER (WHERE a.status='absent') AS absent,
        COUNT(*) FILTER (WHERE a.status='late') AS late,
        COUNT(*) FILTER (WHERE a.status='excused') AS excused
       FROM students s
       LEFT JOIN attendance a ON a.student_id=s.id AND a.term_id=$3
       WHERE s.school_id=$1 AND s.class_id=$2 AND s.is_active=true
       GROUP BY s.id ORDER BY s.full_name`, [s, class_id, term_id]);
    const d = await pool.query(
      `SELECT COUNT(DISTINCT a.att_date) AS days FROM attendance a
       JOIN students s ON s.id=a.student_id
       WHERE a.school_id=$1 AND a.term_id=$3 AND s.class_id=$2`, [s, class_id, term_id]);
    res.json({
      days: Number(d.rows[0].days),
      students: r.rows.map((x) => ({
        student_id: x.student_id, admission_no: x.admission_no, full_name: x.full_name,
        present: Number(x.present), absent: Number(x.absent), late: Number(x.late), excused: Number(x.excused),
      })),
    });
  }));
};
