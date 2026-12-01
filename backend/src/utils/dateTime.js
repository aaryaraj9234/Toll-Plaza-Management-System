// India Standard Time (IST = UTC+5:30) helpers for SQLite & formatting
const IST_OFFSET_MS = 330 * 60 * 1000;
const IST_NOW_SQL = "datetime('now', '+5 hours', '+30 minutes')";
const IST_TODAY_SQL = "date('now', '+5 hours', '+30 minutes')";

function istDateExpr(column) {
  return `date(${column}, '+5 hours', '+30 minutes')`;
}

function getTodayIstDate() {
  return new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function parseSqliteUtc(sqliteOrIso) {
  if (!sqliteOrIso) return null;
  const normalized = sqliteOrIso.includes('T')
    ? sqliteOrIso
    : `${sqliteOrIso.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatIstTimestamp(sqliteOrIso) {
  const d = parseSqliteUtc(sqliteOrIso);
  if (!d) return String(sqliteOrIso || '');
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  const yyyy = ist.getUTCFullYear();
  const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const mi = String(ist.getUTCMinutes()).padStart(2, '0');
  const ss = String(ist.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss} IST`;
}

module.exports = {
  IST_NOW_SQL,
  IST_TODAY_SQL,
  istDateExpr,
  getTodayIstDate,
  formatIstTimestamp,
};
