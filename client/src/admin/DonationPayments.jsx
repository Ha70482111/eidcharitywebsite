import { Fragment, useEffect, useState } from 'react'
import { get, post } from './api.js'
import { useToast } from './ui.jsx'
import { STATUS, num, money, qatarTime, query, downloadCsv } from './donationTools.js'

// Every payment try, with search and filters. The cards choose the status.
const itemsText = d => d.items.map(i => `${i.name} (${i.amount})`).join(' + ')
const ICONS = {
  all: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />,
  paid: <><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.7 2.7L16 9.5" /></>,
  pending: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  unsuccessful: <><circle cx="12" cy="12" r="9" /><path d="m9 9 6 6M15 9l-6 6" /></>,
  money: <><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" /></>,
}
const Icon = ({ name }) => <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>

export default function DonationPayments({ range, test, reload, filters, setFilters }) {
  const toast = useToast()
  const [data, setData] = useState(null)
  const [projects, setProjects] = useState([])
  const [text, setText] = useState(filters.q)
  const [open, setOpen] = useState(null)
  const [busy, setBusy] = useState(null)
  const [again, setAgain] = useState(0)
  const base = { ...range, test: test && 1, q: filters.q, status: filters.status, project: filters.project }
  const qs = query({ ...base, page: filters.page })
  const set = patch => setFilters(f => ({ ...f, page: 1, ...patch }))

  useEffect(() => { setText(filters.q) }, [filters.q])
  useEffect(() => { get('/api/admin/donations/projects').then(d => setProjects(d.projects)).catch(() => {}) }, [])
  useEffect(() => {
    let live = true
    get(`/api/admin/donations/list?${qs}`).then(d => { if (live) setData(d) }).catch(e => { if (live) toast(e.message, 'error') })
    return () => { live = false }
  }, [qs, reload, again])
  if (!data) return <p>جارِ التحميل…</p>

  const sum = (...keys) => keys.reduce((n, k) => n + (data.statuses[k]?.count || 0), 0)
  const cards = [
    ['', 'all', 'إجمالي العمليات', sum(...Object.keys(data.statuses))], ['paid', 'paid', 'مدفوعة', sum('paid')],
    ['pending', 'pending', 'لم تكتمل', sum('pending')], ['unsuccessful', 'unsuccessful', 'فشلت أو ألغيت', sum('failed', 'canceled')],
  ]
  const check = async d => {
    setBusy(d.id)
    try {
      const n = await post(`/api/admin/donations/${d.id}/check`)
      toast(`الحالة عند SkipCash: ${STATUS[n.status]?.[0] || n.status}`)
      setAgain(x => x + 1)
    } catch (e) { toast(e.message, 'error') } finally { setBusy(null) }
  }
  const sendReceipt = async d => {
    const email = window.prompt('ابعت سند القبض على الإيميل ده:', d.email || '')
    if (!email?.trim()) return
    setBusy(d.id)
    try {
      await post(`/api/admin/donations/${d.id}/receipt`, { email: email.trim() })
      toast('تم إرسال سند القبض')
      setAgain(x => x + 1)
    } catch (e) { toast(e.message, 'error') } finally { setBusy(null) }
  }
  const exportCsv = async () => {
    setBusy('csv')
    try {
      const all = await get(`/api/admin/donations/list?${query({ ...base, all: 1 })}`)
      downloadCsv('عمليات الدفع', [
        ['التاريخ (بتوقيت قطر)', 'وقت الدفع', 'الحالة', 'المبلغ (ر.ق)', 'الاسم', 'الجوال', 'البريد', 'المشاريع', 'إهداء إلى', 'وسيلة الدفع', 'رقم سند القبض', 'الرقم المرجعي', 'رقم SkipCash', 'رقم Visa', 'تجريبي'],
        ...all.donations.map(d => [qatarTime(d.created_at), qatarTime(d.paid_at), STATUS[d.status]?.[0] || d.status, d.amount, d.name, d.phone, d.email, itemsText(d), d.gift?.to, d.card_type, d.receipt_no, d.ref, d.payment_id, d.visa_id, d.is_test ? 'نعم' : '']),
      ])
      if (all.total > all.donations.length) toast(`الملف فيه أحدث ${num(all.donations.length)} عملية بس. قلّل الفترة عشان تنزّل الباقي.`, 'error')
    } catch (e) { toast(e.message, 'error') } finally { setBusy(null) }
  }

  const filtered = filters.q || filters.status || filters.project
  const first = (data.page - 1) * data.page_size
  return (
    <>
      <div className="dr-stats">
        {cards.map(([k, look, label, n]) => (
          <button key={k} type="button" className={`dr-stat dr-stat-${look}`} aria-pressed={filters.status === k} onClick={() => set({ status: k })}>
            <Icon name={look} /><strong>{num(n)}</strong><span>{label}</span>
          </button>
        ))}
        <div className="dr-stat dr-stat-money"><Icon name="money" /><strong>{num(data.statuses.paid?.amount, 2)}</strong><span>إجمالي المحصّل (ر.ق)</span></div>
      </div>

      <form className="ad-card dr-filters" onSubmit={e => { e.preventDefault(); set({ q: text.trim() }) }}>
        <label className="ad-label dr-grow">بحث
          <input className="ad-input" type="search" value={text} onChange={e => setText(e.target.value)} placeholder="الاسم، الجوال، رقم السند، الرقم المرجعي…" />
        </label>
        <label className="ad-label">الحالة
          <select className="ad-input" value={filters.status} onChange={e => set({ status: e.target.value })}>
            <option value="">الكل</option>
            <option value="unsuccessful">فشلت أو ألغيت</option>
            {Object.entries(STATUS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label className="ad-label">المشروع
          <select className="ad-input" value={filters.project} onChange={e => set({ project: e.target.value })}>
            <option value="">الكل</option>
            <option value="gift">هدايا (أغلى هدية)</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name || `مشروع ${p.id}`}</option>)}
          </select>
        </label>
        <div className="ad-page-actions">
          <button className="ad-btn ad-btn-primary">بحث</button>
          {filtered && <button type="button" className="ad-btn ad-btn-light" onClick={() => { setText(''); set({ q: '', status: '', project: '' }) }}>مسح الفلاتر</button>}
          <button type="button" className="ad-btn ad-btn-light" disabled={!data.total || busy === 'csv'} onClick={exportCsv}>{busy === 'csv' ? 'لحظة…' : 'تحميل Excel (CSV)'}</button>
        </div>
      </form>

      <div className="ad-card dr-table-card">
        {!data.total ? <p className="ad-help" style={{ margin: 20 }}>مفيش عمليات {test && 'تجريبية '}بالاختيارات دي.</p> : (
          <div className="dr-scroll">
            <table className="dr-table">
              <thead><tr>{['رقم السند', 'المتبرع', 'الجوال', 'المشروع', 'المبلغ', 'الحالة', 'التاريخ', 'التفاصيل'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
              <tbody>
                {data.donations.map(d => {
                  const [label, color] = STATUS[d.status] || [d.status, '#6A6560']
                  return (
                    <Fragment key={d.id}>
                      <tr>
                        <td>{d.receipt_no ? <bdi dir="ltr" className="dr-receipt">{d.receipt_no}</bdi> : '—'}</td>
                        <td><strong>{d.name}</strong></td>
                        <td><bdi dir="ltr">{d.phone}</bdi></td>
                        <td className="dr-project">{d.gift && <b>هدية: </b>}{d.items[0]?.name}{d.items.length > 1 && ` +${d.items.length - 1}`}</td>
                        <td><strong>{money(d.amount)}</strong></td>
                        <td><span className="dr-badge" style={{ color }}>{label}</span></td>
                        <td><bdi dir="ltr">{qatarTime(d.paid_at || d.created_at)}</bdi></td>
                        <td><button type="button" className="ad-btn ad-btn-light" aria-expanded={open === d.id} aria-label={`تفاصيل تبرع ${d.name}`} onClick={() => setOpen(open === d.id ? null : d.id)}>{open === d.id ? 'إخفاء' : 'عرض'}</button></td>
                      </tr>
                      {open === d.id && <tr className="dr-open"><td colSpan={8}><Details d={d} busy={busy === d.id} onCheck={() => check(d)} onReceipt={() => sendReceipt(d)} /></td></tr>}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {data.total > 0 && (
          <div className="dr-pages">
            <span>من {num(first + 1)} إلى {num(first + data.donations.length)}، من إجمالي {num(data.total)}</span>
            {data.pages > 1 && (
              <div className="ad-page-actions">
                <button type="button" className="ad-btn ad-btn-light" disabled={data.page <= 1} onClick={() => setFilters(f => ({ ...f, page: data.page - 1 }))}>السابق</button>
                <span>صفحة {num(data.page)} من {num(data.pages)}</span>
                <button type="button" className="ad-btn ad-btn-light" disabled={data.page >= data.pages} onClick={() => setFilters(f => ({ ...f, page: data.page + 1 }))}>التالي</button>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  )
}

function Details({ d, busy, onCheck, onReceipt }) {
  const rows = [['المشاريع', itemsText(d)], ['البريد', d.email], ['إهداء', d.gift && [d.gift.occasion, `من ${d.gift.from} إلى ${d.gift.to}`, d.gift.phone, d.gift.message].filter(Boolean).join('\n')],
    ['وقت المحاولة', qatarTime(d.created_at)], ['وقت الدفع', qatarTime(d.paid_at)], ['وسيلة الدفع', d.card_type], ['السند اتبعت بالإيميل', qatarTime(d.receipt_mailed_at)],
    ['الرقم المرجعي', d.ref], ['رقم SkipCash', d.payment_id], ['رقم Visa', d.visa_id]].filter(r => r[1])
  return (
    <div className="dr-details">
      {d.status === 'review' && <p className="ad-error">المبلغ المدفوع عند SkipCash مختلف عن المبلغ المسجل هنا. راجع العملية في لوحة التاجر.</p>}
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd><bdi dir={/[\u0600-\u06FF]/.test(v) ? 'rtl' : 'ltr'}>{v}</bdi></dd></div>)}</dl>
      <div className="ad-page-actions">
        {d.receipt_no && ['paid', 'refunded'].includes(d.status) && <>
          <a className="ad-btn ad-btn-primary" href={`/pay/receipt?ref=${d.ref}`} target="_blank" rel="noopener">افتح سند القبض واطبعه</a>
          <button type="button" className="ad-btn ad-btn-light" disabled={busy} onClick={onReceipt}>{busy ? 'لحظة…' : 'ابعت السند بالإيميل'}</button>
        </>}
        {['pending', 'failed', 'canceled'].includes(d.status) && d.payment_id &&
          <button type="button" className="ad-btn ad-btn-light" disabled={busy} onClick={onCheck}>{busy ? 'لحظة…' : 'اسأل SkipCash عن الحالة'}</button>}
      </div>
    </div>
  )
}
