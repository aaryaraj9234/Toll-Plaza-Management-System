export function formatINR(paise) {
  const inr = Number(paise || 0) / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(inr);
}

export function formatDateTime(isoOrSqlite) {
  if (!isoOrSqlite) return '—';
  const normalized = isoOrSqlite.includes('T') ? isoOrSqlite : isoOrSqlite.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return isoOrSqlite;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function normalizeRegInput(val) {
  return String(val || '')
    .replace(/[\s-]+/g, '')
    .toUpperCase();
}

export function isValidIndianReg(val) {
  const norm = normalizeRegInput(val);
  return /^([A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{1,4}|[0-9]{2}BH[0-9]{4}[A-Z]{1,2})$/.test(norm);
}

export function computeChangeDuePaise(cashCollectedInr, tollAmountPaise) {
  const cashNum = Number(cashCollectedInr);
  if (!Number.isFinite(cashNum) || cashNum < 0) return { valid: false, cashPaise: 0, changePaise: 0 };
  const cashPaise = Math.round(cashNum * 100);
  const tollPaise = Number(tollAmountPaise || 0);
  if (cashPaise < tollPaise) return { valid: false, cashPaise, changePaise: 0 };
  return { valid: true, cashPaise, changePaise: cashPaise - tollPaise };
}
