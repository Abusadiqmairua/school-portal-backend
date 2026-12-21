const { getAssessments, valuesOf } = require('./assess-lib');

module.exports = (app, pool, auth, only, wrap) => {
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  const NEXT = { 'first term': 'Second Term', 'second term': 'Third Term' };
  const MEM = `(SELECT s2.id FROM students s2
     LEFT JOIN enrollments e ON e.student_id=s2.id AND e.session_id=$4
     WHERE s2.school_id=$1 AND COALESCE(e.class_id,s2.class_id)=$3 AND (s2.is_active=true OR e.id IS NOT NULL))`;

  app.get('/api/results/class', auth, only('school_admin'), wrap(async (req, res) => {
    const { class_id, term_id } = req.query;
    if (!isId(class_id) || !isId(term_id)) return res.status(400).json({ error: 'Select class and term' });
    const s = req.user.school_id;

    const [sch, cls, trm] = await Promise.all([
      pool.query('SELECT name,address,phone,motto,logo_url FROM schools WHERE id=$1', [s]),
      pool.query(
        `SELECT c.name,c.stream,sec.name AS section_name,(SELECT string_agg(u2.full_name, ', ' ORDER BY u2.full_name) FROM class_teachers ct JOIN users u2 ON u2.id=ct.teacher_id WHERE ct.class_id=c.id) AS teacher_name
         FROM classes c LEFT JOIN sections sec ON sec.id=c.section_id LEFT JOIN users u ON u.id=c.class_teacher_id
         WHERE c.id=$1 AND c.school_id=$2`, [class_id, s]),
      pool.query(
        `SELECT t.name,t.session_id,se.name AS session_name,to_char(t.resumption_date,'DD Mon, YYYY') AS resumption_date,t.next_term_fee
         FROM terms t JOIN sessions se ON se.id=t.session_id WHERE t.id=$1 AND t.school_id=$2`, [term_id, s]),
    ]);
    if (!cls.rowCount || !trm.rowCount) return res.status(404).json({ error: 'Class or term not found' });
    const A = await getAssessments(pool, s);

    const p = [s, term_id, class_id, trm.rows[0].session_id];
    const [stu, sub, allSub, sco, gr, att, days, rem] = await Promise.all([
      pool.query(
        `SELECT id,admission_no,full_name,gender,to_char(date_of_birth,'DD Mon YYYY') AS dob,photo_url
         FROM students WHERE id IN ${MEM} AND $2::uuid IS NOT NULL ORDER BY full_name`, p),
      pool.query(
        `SELECT DISTINCT b.id, b.name FROM scores sc JOIN subjects b ON b.id=sc.subject_id
         WHERE sc.school_id=$1 AND sc.term_id=$2 AND sc.student_id IN ${MEM} ORDER BY b.name`, p),
      pool.query(
        `SELECT b.id,b.name FROM subjects b
         WHERE b.school_id=$1 AND (b.section_id IS NULL
           OR (SELECT section_id FROM classes WHERE id=$2) IS NULL
           OR b.section_id=(SELECT section_id FROM classes WHERE id=$2)) ORDER BY b.name`, [s, class_id]),
      pool.query(
        `SELECT sc.student_id, sc.subject_id, sc.ca, sc.exam, sc.parts FROM scores sc
         WHERE sc.school_id=$1 AND sc.term_id=$2 AND sc.student_id IN ${MEM}`, p),
      pool.query('SELECT grade,min_score,max_score,remark FROM grading_scales WHERE school_id=$1 ORDER BY min_score DESC', [s]),
      pool.query(
        `SELECT a.student_id,
           COUNT(*) FILTER (WHERE a.status='present') AS present,
           COUNT(*) FILTER (WHERE a.status='absent') AS absent,
           COUNT(*) FILTER (WHERE a.status='late') AS late,
           COUNT(*) FILTER (WHERE a.status='excused') AS excused
         FROM attendance a
         WHERE a.school_id=$1 AND a.term_id=$2 AND a.student_id IN ${MEM} GROUP BY a.student_id`, p),
      pool.query(
        `SELECT COUNT(DISTINCT a.att_date) AS days FROM attendance a
         WHERE a.school_id=$1 AND a.term_id=$2 AND a.student_id IN ${MEM}`, p),
      pool.query(
        `SELECT rr.student_id, rr.teacher_remark, rr.principal_remark FROM result_remarks rr
         WHERE rr.school_id=$1 AND rr.term_id=$2 AND rr.student_id IN ${MEM}`, p),
    ]);

    const attendance = {}, remarks = {};
    att.rows.forEach((a) => {
      attendance[a.student_id] = { present: Number(a.present), absent: Number(a.absent), late: Number(a.late), excused: Number(a.excused) };
    });
    rem.rows.forEach((r) => { remarks[r.student_id] = { teacher: r.teacher_remark, principal: r.principal_remark }; });

    const seen = new Set(), all = [];
    allSub.rows.concat(sub.rows).forEach((b) => { if (!seen.has(b.id)) { seen.add(b.id); all.push(b); } });
    all.sort((a, b) => a.name.localeCompare(b.name));

    let next = null;
    const nn = NEXT[String(trm.rows[0].name || '').toLowerCase().trim()];
    if (nn) {
      const nt = await pool.query(
        'SELECT id,name FROM terms WHERE school_id=$1 AND session_id=$2 AND lower(name)=lower($3) LIMIT 1',
        [s, trm.rows[0].session_id, nn]);
      if (nt.rowCount) {
        const f = await pool.query(
          `SELECT COALESCE(SUM(amount),0) AS total FROM fee_structures
           WHERE school_id=$1 AND term_id=$2 AND (class_id IS NULL OR class_id=$3)`, [s, nt.rows[0].id, class_id]);
        next = { name: nt.rows[0].name, fees: Number(f.rows[0].total) };
      }
    }

    res.json({
      school: sch.rows[0],
      cls: cls.rows[0],
      term: trm.rows[0],
      next,
      students: stu.rows,
      subjects: sub.rows,
      all_subjects: all,
      scores: sco.rows.map((r) => ({
        student_id: r.student_id, subject_id: r.subject_id, ca: Number(r.ca), exam: Number(r.exam), vals: valuesOf(r, A),
      })),
      assessments: A,
      grading: gr.rows,
      attendance,
      days: Number(days.rows[0].days),
      remarks,
    });
  }));
};
