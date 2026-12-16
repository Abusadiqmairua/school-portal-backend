module.exports = (app, pool, auth, only, wrap) => {
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);

  app.get('/api/results/class', auth, only('school_admin'), wrap(async (req, res) => {
    const { class_id, term_id } = req.query;
    if (!isId(class_id) || !isId(term_id)) return res.status(400).json({ error: 'Select class and term' });
    const s = req.user.school_id;

    const [sch, cls, trm] = await Promise.all([
      pool.query('SELECT name,address,phone,motto FROM schools WHERE id=$1', [s]),
      pool.query('SELECT c.name,c.stream FROM classes c WHERE c.id=$1 AND c.school_id=$2', [class_id, s]),
      pool.query(
        `SELECT t.name, se.name AS session_name, to_char(t.resumption_date,'DD Mon YYYY') AS resumption_date, t.next_term_fee
         FROM terms t JOIN sessions se ON se.id=t.session_id WHERE t.id=$1 AND t.school_id=$2`, [term_id, s]),
    ]);
    if (!cls.rowCount || !trm.rowCount) return res.status(404).json({ error: 'Class or term not found' });

    const [stu, sub, sco, gr] = await Promise.all([
      pool.query('SELECT id,admission_no,full_name,gender FROM students WHERE school_id=$1 AND class_id=$2 AND is_active=true ORDER BY full_name', [s, class_id]),
      pool.query(
        `SELECT DISTINCT b.id, b.name FROM scores sc
         JOIN subjects b ON b.id=sc.subject_id JOIN students st ON st.id=sc.student_id
         WHERE sc.school_id=$1 AND sc.term_id=$2 AND st.class_id=$3 ORDER BY b.name`, [s, term_id, class_id]),
      pool.query(
        `SELECT sc.student_id, sc.subject_id, sc.ca, sc.exam FROM scores sc
         JOIN students st ON st.id=sc.student_id
         WHERE sc.school_id=$1 AND sc.term_id=$2 AND st.class_id=$3`, [s, term_id, class_id]),
      pool.query('SELECT grade,min_score,max_score,remark FROM grading_scales WHERE school_id=$1 ORDER BY min_score DESC', [s]),
    ]);

    res.json({
      school: sch.rows[0],
      cls: cls.rows[0],
      term: trm.rows[0],
      students: stu.rows,
      subjects: sub.rows,
      scores: sco.rows.map((r) => ({ student_id: r.student_id, subject_id: r.subject_id, ca: Number(r.ca), exam: Number(r.exam) })),
      grading: gr.rows,
    });
  }));
};
