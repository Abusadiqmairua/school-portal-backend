const DEFAULT = [
  { id: 'ca1', name: 'CA 1', kind: 'ca', max_score: 40 },
  { id: 'exam', name: 'Exam', kind: 'exam', max_score: 60 },
];

async function getAssessments(pool, s) {
  const r = await pool.query(
    'SELECT id,name,kind,max_score FROM assessments WHERE school_id=$1 ORDER BY position, name', [s]);
  return r.rowCount ? r.rows : DEFAULT;
}

// marks of one score row, keyed by assessment id (old scores fall back to CA total + Exam)
function valuesOf(row, A) {
  const p = row.parts && typeof row.parts === 'object' ? row.parts : {};
  const out = {};
  if (A.some((a) => p[a.id] != null)) {
    A.forEach((a) => { if (p[a.id] != null) out[a.id] = Number(p[a.id]); });
    return out;
  }
  const firstCa = A.find((a) => a.kind === 'ca');
  const ex = A.find((a) => a.kind === 'exam');
  if (firstCa && row.ca != null) out[firstCa.id] = Number(row.ca);
  if (ex && row.exam != null) out[ex.id] = Number(row.exam);
  return out;
}

module.exports = { DEFAULT, getAssessments, valuesOf };
