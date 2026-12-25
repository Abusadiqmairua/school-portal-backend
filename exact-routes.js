
module.exports = (app, pool, auth, only, wrap) => {
  const admin = [auth, only('school_admin')];
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);

  app.get('/api/class-teachers', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id;
    const [c, t] = await Promise.all([
      pool.query(
        `SELECT c.id,c.name,c.stream,c.class_teacher_id,u.full_name AS teacher_name
         FROM classes c LEFT JOIN users u ON u.id=c.class_teacher_id
         WHERE c.school_id=$1 ORDER BY c.name,c.stream`, [s]),
      pool.query("SELECT id,full_name FROM users WHERE school_id=$1 AND role='teacher' AND is_active=true ORDER BY full_name", [s]),
    ]);
    res.json({ classes: c.rows, teachers: t.rows });
  }));

  app.put('/api/class-teachers/:id', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id;
    const tid = req.body.teacher_id || null;
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    if (tid) {
      const ok = isId(tid) && (await pool.query("SELECT 1 FROM users WHERE id=$1 AND school_id=$2 AND role='teacher'", [tid, s])).rowCount;
      if (!ok) return res.status(400).json({ error: 'Bad teacher' });
    }
    await pool.query('UPDATE classes SET class_teacher_id=$1 WHERE id=$2 AND school_id=$3', [tid, req.params.id, s]);
    res.json({ ok: true });
  }));

  app.get('/api/photos', ...admin, wrap(async (req, res) => {
    if (!isId(req.query.class_id)) return res.status(400).json({ error: 'Select a class' });
    const r = await pool.query(
      'SELECT id,admission_no,full_name,photo_url FROM students WHERE school_id=$1 AND class_id=$2 AND is_active=true ORDER BY full_name',
      [req.user.school_id, req.query.class_id]);
    res.json(r.rows);
  }));

  app.put('/api/students/:id/photo', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id;
    const id = req.params.id;

    if (!isId(id)) return res.status(400).json({ error: 'Bad request' });

    const student = await pool.query(
      'SELECT id FROM students WHERE id=$1 AND school_id=$2',
      [id, s]
    );

    if (!student.rowCount)
      return res.status(404).json({ error: 'Student not found' });

    if (req.body.remove) {
      await pool.query(
        'UPDATE students SET photo_url=NULL, photo_public_id=NULL WHERE id=$1 AND school_id=$2',
        [id, s]
      );
      return res.json({ ok: true });
    }

    const p = req.body.photo_url;
    const publicId = req.body.photo_public_id;

    const isBase64 =
      typeof p === 'string' &&
      /^data:image\/(png|jpeg);base64,/.test(p) &&
      p.length <= 150000;

    const isCloudinary =
      typeof p === 'string' &&
      p.length < 1000 &&
      /^https:\/\/res\.cloudinary\.com\/wzvsn9s3\/image\/upload\/(?:v\d+\/)?[A-Za-z0-9_%./-]+\.(?:jpg|jpeg|png|webp)$/i.test(p) &&
      typeof publicId === 'string' &&
      publicId.length > 0 &&
      publicId.length <= 300 &&
      /^[A-Za-z0-9_/-]+$/.test(publicId) &&
      !publicId.includes('..') &&
      !publicId.startsWith('/') &&
      !publicId.endsWith('/');

    if (!isBase64 && !isCloudinary)
      return res.status(400).json({ error: 'Invalid photo' });

    await pool.query(
      'UPDATE students SET photo_url=$1, photo_public_id=$2 WHERE id=$3 AND school_id=$4',
      [p, isCloudinary ? publicId : null, id, s]
    );

    res.json({ ok: true });
  }));
};
