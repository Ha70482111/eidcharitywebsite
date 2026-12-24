// Shared by the donation pages of /admin: labels, number and date formats (always Qatar time), periods and Excel files.

export const STATUS = {
  paid: ['مدفوع', '#1F7A4D'], pending: ['لم يكتمل', '#7E6124'], failed: ['فشل', '#A32020'], canceled: ['ملغي', '#6A6560'],
  refunded: ['مُسترد', '#003049'], review: ['يحتاج مراجعة', '#A32020'],
}

export const num = (n, digits = 0) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: digits })
export const money = n => `${num(n, 2)} ر.ق`
/** 1,240 → 1.2K, for chart axes. */
export const compact = n => (n >= 1e6 ? `${num(n / 1e6, 1)}M` : n >= 10000 ? `${num(n / 1000, 1)}K` : num(n, 1))
export const percent = (part, whole) => {
  const p = whole > 0 ? (part / whole) * 100 : 0
  return p > 0 && p < 1 ? 'أقل من 1%' : `${num(p)}%`
}

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
export const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
/** '2026-12-24' → 24 ديسمبر 2026, '2026-12' → ديسمبر 2026 */
export function dayName(key, withYear = true) {
  const [y, m, d] = key.split('-')
  return [d && Number(d), MONTHS[m - 1], withYear && y].filter(Boolean).join(' ')
}
/** A stored UTC time on a Qatar clock: '2026-12-24 10:43' */
export function qatarTime(iso) {
  const t = new Date(iso)
  return !iso || isNaN(t) ? '' : new Date(t.getTime() + 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')
}

export const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10)
export const PERIODS = [
  ['7', 'آخر 7 أيام', () => ({ from: addDays(today(), -6), to: today() })],
  ['30', 'آخر 30 يوم', () => ({ from: addDays(today(), -29), to: today() })],
  ['month', 'الشهر الحالي', () => ({ from: `${today().slice(0, 7)}-01`, to: today() })],
  ['year', 'السنة الحالية', () => ({ from: `${today().slice(0, 4)}-01-01`, to: today() })],
  ['all', 'كل الفترة', () => ({ from: '', to: '' })],
]

/** Query string without the empty values. */
export const query = o => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null && v !== false)).toString()

/** Downloads rows as a CSV file that Excel opens in Arabic. */
export function downloadCsv(name, rows) {
  // a leading = + - @ would run as a formula in Excel
  const cell = v => { const s = String(v ?? ''); return `"${(typeof v !== 'number' && /^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  a.download = `${name}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
