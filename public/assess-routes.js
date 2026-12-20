const { getAssessments } = require('./assess-lib');

module.exports = (app, pool, auth, only, wrap) => {
  const admin = [auth, only('school_admin')];

  app.get('/api/assessments', ...admin, wrap(async (req, res) => {
    const s = req.user.school_id;
    const c = await pool.query('SELECT count(*) AS n FROM assessments WHERE school_id=$1', [s]);
    res.json({ rows: await getAssessments(pool, s), custom: Number(c.rows[0].n) > 0 });
  }));

  app.put('/api/assessments', ...admin, wrap(async (req, res) => {
    const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
    const a = rows.map((r) => ({
      name: String(r.name || '').trim().slice(0, 20),
      kind: r.kind === 'exam' ? 'exam' : 'ca',
      max: Number(r.max_score),
    }));
    if (a.length < 2 || a.length > 6) return res.status(400).json({ error: 'Use between 2 and 6 assessments' });
    if (a.filter((x) => x.kind === 'exam').length !== 1) return res.status(400).json({ error: 'There must be exactly one Exam' });
    const seen = new Set();
    for (const x of a) {
      if (!x.name) return res.status(400).json({ error: 'Every assessment needs a name' });
      if (seen.has(x.name.toLowerCase())) return res.status(400).json({ error: 'The name ' + x.name + ' is used twice' });
      seen.add(x.name.toLowerCase());
      if (!Number.isInteger(x.max) || x.max < 1 || x.max > 100)
        return res.status(400).json({ error: 'Maximum marks for ' + x.name + ' must be a whole number from 1 to 100' });
    }
    const sum = a.reduce((t, x) => t + x.max, 0);
    if (sum !== 100) return res.status(400).json({ error: 'The maximum marks must add up to 100 (now ' + sum + ')' });
    a.sort((p, q) => (p.kind === 'exam') - (q.kind === 'exam'));

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM assessments WHERE school_id=$1', [req.user.school_id]);
      for (let i = 0; i < a.length; i++)
        await client.query('INSERT INTO assessments (school_id,name,kind,max_score,position) VALUES ($1,$2,$3,$4,$5)',
          [req.user.school_id, a[i].name, a[i].kind, a[i].max, i]);
      await client.query('COMMIT');
      res.json({ ok: true });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }));
};
