// Edits arrive newest first. A recent change of direction can retire an old
// habit even when the lifetime count still looks persuasive.
export function consensus<T>(rows: T[], match: (row: T) => boolean) {
  const recent = rows.slice(0, 6);
  const hits = recent.filter(match);
  if (
    hits.length >= 4 &&
    hits.length * 3 >= recent.length * 2 &&
    rows.length > 6
  ) {
    return { hits, total: recent.length };
  }
  if (rows.length >= 6 && (hits.length < 3 || !rows.slice(0, 3).some(match)))
    return;
  return { hits: rows.filter(match), total: rows.length };
}
