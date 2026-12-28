const https = require('https');
const crypto = require('crypto');

module.exports = (app, pool, auth, only, wrap) => {
  const admin = [auth, only('school_admin')];
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);

  // Delete an old photo from Cloudinary. A failure here never blocks the save.
  const destroyPhoto = async (publicId) => {
    // Never delete an image that any student record still uses
    const used = await pool.query('SELECT 1 FROM students WHERE photo_public_id=$1 LIMIT 1', [publicId]);
    if (used.rowCount) return;

    let cfg;
    try { cfg = new URL((process.env.CLOUDINARY_URL || '').trim()); } catch (e) { cfg = null; }
    if (!cfg || cfg.protocol !== 'cloudinary:' || cfg.hostname !== 'wzvsn9s3' || !cfg.username || !cfg.password) {
      console.error('Cloudinary delete skipped: check CLOUDINARY_URL. Photo left:', publicId);
      return;
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = crypto.createHash('sha1')
      .update(`invalidate=true&public_id=${publicId}&timestamp=${timestamp}${decodeURIComponent(cfg.password)}`)
      .digest('hex');
    const body = new URLSearchParams({
      public_id: publicId, timestamp, invalidate: 'true',
      api_key: decodeURIComponent(cfg.username), signature,
    }).toString();

    const reply = await new Promise((resolve, reject) => {
      const r = https.request({
        method: 'POST',
        hostname: 'api.cloudinary.com',
        path: `/v1_1/${cfg.hostname}/image/destroy`,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(body),
        },
        timeout: 10000,
      }, (res) => {
        let data = '';
        res.on('data', (c) => { data += c; });
        res.on('end', () => resolve({ status: res.statusCode, data }));
      });
      r.on('timeout', () => r.destroy(new Error('timeout')));
      r.on('error', reject);
      r.end(body);
    });

    let result = '';
    try { result = JSON.parse(reply.data).result; } catch (e) { /* not JSON */ }
    if (result === 'ok') console.log('Cloudinary photo deleted:', publicId);
    else console.error('Cloudinary delete failed:', publicId, reply.status, result || '');
  };

  const cleanUp = (publicId) => {
    if (publicId) destroyPhoto(publicId).catch((e) => console.error('Cloudinary delete error:', publicId, e.message));
  };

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
      'SELECT id, photo_public_id FROM students WHERE id=$1 AND school_id=$2',
      [id, s]
    );

    if (!student.rowCount)
      return res.status(404).json({ error: 'Student not found' });

    const oldId = student.rows[0].photo_public_id;

    if (req.body.remove) {
      await pool.query(
        'UPDATE students SET photo_url=NULL, photo_public_id=NULL WHERE id=$1 AND school_id=$2',
        [id, s]
      );
      cleanUp(oldId);
      return res.json({ ok: true });
    }

    const p = req.body.photo_url;
    const publicId = req.body.photo_public_id;

    const isBase64 =
      typeof p === 'string' &&
      /^data:image\/(png|jpeg);base64,/.test(p) &&
      p.length <= 150000;

    const urlParts =
      typeof p === 'string' && p.length < 1000 &&
      p.match(/^https:\/\/res\.cloudinary\.com\/wzvsn9s3\/image\/upload\/(?:v\d+\/)?([A-Za-z0-9_%./-]+)\.(?:jpg|jpeg|png|webp)$/i);

    // The public ID must be the one inside the URL
    const isCloudinary =
      !!urlParts &&
      urlParts[1] === publicId &&
      publicId.length <= 300 &&
      /^[A-Za-z0-9_/-]+$/.test(publicId) &&
      !publicId.startsWith('/') &&
      !publicId.endsWith('/');

    if (!isBase64 && !isCloudinary)
      return res.status(400).json({ error: 'Invalid photo' });

    const newId = isCloudinary ? publicId : null;

    await pool.query(
      'UPDATE students SET photo_url=$1, photo_public_id=$2 WHERE id=$3 AND school_id=$4',
      [p, newId, id, s]
    );

    if (oldId !== newId) cleanUp(oldId);

    res.json({ ok: true });
  }));
};
