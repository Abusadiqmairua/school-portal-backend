module.exports = (app, pool, auth, only, wrap) => {
  const admin = [auth, only('school_admin')];
  const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);

  // Block changes to a locked term
  const guard = async (req, res, next) => {
    try {
      const t = req.body && req.body.term_id;
      if (isId(t)) {
        const r = await pool.query('SELECT is_locked FROM terms WHERE id=$1 AND school_id=$2', [t, req.user.school_id]);
        if (r.rows[0] && r.rows[0].is_locked)
          return res.status(423).json({ error: 'This term is locked. Ask the school admin to unlock it.' });
      }
      next();
    } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
  };
  app.post(['/api/scores', '/api/attendance', '/api/remarks'], auth, guard);

  app.get('/api/terms/status', ...admin, wrap(async (req, res) => {
    const r = await pool.query(
      `SELECT t.id,t.name,t.is_current,t.is_locked,se.name AS session_name
       FROM terms t JOIN sessions se ON se.id=t.session_id
       WHERE t.school_id=$1 ORDER BY se.name DESC, t.name`, [req.user.school_id]);
    res.json(r.rows);
  }));

  app.put('/api/terms/:id/lock', ...admin, wrap(async (req, res) => {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    await pool.query('UPDATE terms SET is_locked=$1 WHERE id=$2 AND school_id=$3', [!!req.body.locked, req.params.id, req.user.school_id]);
    res.json({ ok: true });
  }));

  app.get('/api/processing/summary', ...admin, wrap(async (req, res) => {
    if (!isId(req.query.term_id)) return res.status(400).json({ error: 'Select a term' });
    const r = await pool.query(
      `SELECT c.id,c.name,c.stream,
        (SELECT COUNT(*) FROM students s WHERE s.class_id=c.id AND s.is_active=true) AS students,
        (SELECT COUNT(DISTINCT sc.student_id) FROM scores sc JOIN students s ON s.id=sc.student_id
          WHERE s.class_id=c.id AND sc.term_id=$2) AS scored,
        (SELECT COUNT(DISTINCT a.att_date) FROM attendance a JOIN students s ON s.id=a.student_id
          WHERE s.class_id=c.id AND a.term_id=$2) AS att_days
       FROM classes c WHERE c.school_id=$1 ORDER BY c.name,c.stream`, [req.user.school_id, req.query.term_id]);
    res.json(r.rows.map((x) => ({ id: x.id, name: x.name, stream: x.stream, students: Number(x.students), scored: Number(x.scored), att_days: Number(x.att_days) })));
  }));

  // ----- promotion -----
  async function promoteInfo(s) {
    const ss = await pool.query(
      `SELECT se.id,se.name,se.is_current,COUNT(t.id) AS terms,COUNT(t.id) FILTER (WHERE t.is_locked) AS locked
       FROM sessions se LEFT JOIN terms t ON t.session_id=se.id
       WHERE se.school_id=$1 GROUP BY se.id ORDER BY se.name DESC`, [s]);
    const cur = ss.rows.find((x) => x.is_current);
    if (!cur) return { ok: false, reason: 'Create the new academic session and tick "Current session" in School setup.' };
    const from = ss.rows.find((x) => !x.is_current && Number(x.terms) > 0 && Number(x.locked) === Number(x.terms));
    if (!from) return { ok: false, reason: 'No completed session found. Lock all terms of the previous session, and make the new session the current one.' };
    return { ok: true, from: { id: from.id, name: from.name }, to: { id: cur.id, name: cur.name } };
  }
  const ELIG = `SELECT s.id,s.admission_no,s.full_name FROM students s
    WHERE s.school_id=$1 AND s.class_id=$2 AND s.is_active=true
    AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id=s.id AND e.session_id=$3)
    ORDER BY s.full_name`;

  app.get('/api/promote/status', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id;
    const info = await promoteInfo(s);
    const c = await pool.query('SELECT id,name,stream FROM classes WHERE school_id=$1 ORDER BY name,stream', [s]);
    res.json(Object.assign({}, info, { classes: c.rows }));
  }));

  app.get('/api/promote/students', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id;
    const info = await promoteInfo(s);
    if (!info.ok) return res.status(400).json({ error: info.reason });
    if (!isId(req.query.class_id)) return res.status(400).json({ error: 'Select a class' });
    const r = await pool.query(ELIG, [s, req.query.class_id, info.from.id]);
    res.json(r.rows);
  }));

  app.post('/api/promote', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id, b = req.body;
    const info = await promoteInfo(s);
    if (!info.ok) return res.status(400).json({ error: info.reason });
    if (!isId(b.from_class_id)) return res.status(400).json({ error: 'Select a class' });
    const grad = !!b.graduate;
    const own = async (id) => isId(id) && (await pool.query('SELECT 1 FROM classes WHERE id=$1 AND school_id=$2', [id, s])).rowCount > 0;
    if (!(await own(b.from_class_id))) return res.status(400).json({ error: 'Bad class' });
    if (!grad && b.to_class_id) {
      if (b.to_class_id === b.from_class_id) return res.status(400).json({ error: 'Pick a different class to promote into' });
      if (!(await own(b.to_class_id))) return res.status(400).json({ error: 'Bad class' });
    }
    const elig = await pool.query(ELIG, [s, b.from_class_id, info.from.id]);
    const ok = new Set(elig.rows.map((r) => r.id));
    const pids = (Array.isArray(b.promote_ids) ? b.promote_ids : []).filter((id) => ok.has(id));
    const rids = (Array.isArray(b.repeat_ids) ? b.repeat_ids : []).filter((id) => ok.has(id) && !pids.includes(id));
    if (!pids.length && !rids.length) return res.status(400).json({ error: 'No students selected' });
    if (pids.length && !grad && !b.to_class_id) return res.status(400).json({ error: 'Choose the class to promote into' });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO enrollments (school_id,student_id,session_id,class_id)
         SELECT $1, x, $2, $3 FROM unnest($4::uuid[]) AS x ON CONFLICT (student_id,session_id) DO NOTHING`,
        [s, info.from.id, b.from_class_id, pids.concat(rids)]);
      if (pids.length) {
        if (grad) await client.query('UPDATE students SET is_active=false WHERE school_id=$1 AND id=ANY($2::uuid[])', [s, pids]);
        else await client.query('UPDATE students SET class_id=$1 WHERE school_id=$2 AND id=ANY($3::uuid[])', [b.to_class_id, s, pids]);
      }
      await client.query('COMMIT');
      res.json({ promoted: pids.length, repeating: rids.length });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }));
};
