module.exports = (app, pool, auth, only, wrap) => {
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  const MEM = `(SELECT s2.id FROM students s2
     LEFT JOIN enrollments e ON e.student_id=s2.id AND e.session_id=$3
     WHERE s2.school_id=$1 AND COALESCE(e.class_id,s2.class_id)=$2 AND (s2.is_active=true OR e.id IS NOT NULL))`;

  app.get('/api/results/session', auth, only('school_admin'), wrap(async (req, res) => {
    const { class_id, term_id } = req.query;
    if (!isId(class_id) || !isId(term_id)) return res.status(400).json({ error: 'Select class and term' });
    const s = req.user.school_id;
    const t = await pool.query(
      'SELECT t.session_id, se.name AS session_name FROM terms t JOIN sessions se ON se.id=t.session_id WHERE t.id=$1 AND t.school_id=$2',
      [term_id, s]);
    if (!t.rowCount) return res.status(404).json({ error: 'Term not found' });
    const sid = t.rows[0].session_id;
    const p = [s, class_id, sid];

    const [sch, cls, terms, stu, sub, sco, gr] = await Promise.all([
      pool.query('SELECT name,motto,logo_url FROM schools WHERE id=$1', [s]),
      pool.query('SELECT name,stream FROM classes WHERE id=$1 AND school_id=$2', [class_id, s]),
      pool.query('SELECT id,name FROM terms WHERE school_id=$1 AND session_id=$2 ORDER BY name', [s, sid]),
      pool.query(`SELECT id,admission_no,full_name FROM students WHERE id IN ${MEM} ORDER BY full_name`, p),
      pool.query(
        `SELECT b.id,b.name FROM subjects b
         WHERE b.school_id=$1 AND (
           b.section_id IS NULL
           OR (SELECT section_id FROM classes WHERE id=$2) IS NULL
           OR b.section_id=(SELECT section_id FROM classes WHERE id=$2)
           OR b.id IN (SELECT sc.subject_id FROM scores sc JOIN terms tm ON tm.id=sc.term_id
                       WHERE tm.session_id=$3 AND sc.student_id IN ${MEM}))
         ORDER BY b.name`, p),
      pool.query(
        `SELECT sc.student_id,sc.subject_id,sc.term_id,sc.ca,sc.exam FROM scores sc
         JOIN terms tm ON tm.id=sc.term_id
         WHERE sc.school_id=$1 AND tm.session_id=$3 AND sc.student_id IN ${MEM}`, p),
      pool.query('SELECT grade,min_score,max_score FROM grading_scales WHERE school_id=$1 ORDER BY min_score DESC', [s]),
    ]);
    if (!cls.rowCount) return res.status(404).json({ error: 'Class not found' });

    res.json({
      school: sch.rows[0],
      cls: cls.rows[0],
      session_name: t.rows[0].session_name,
      terms: terms.rows,
      students: stu.rows,
      subjects: sub.rows,
      scores: sco.rows.map((r) => ({ student_id: r.student_id, subject_id: r.subject_id, term_id: r.term_id, ca: Number(r.ca), exam: Number(r.exam) })),
      grading: gr.rows,
    });
  }));
};
