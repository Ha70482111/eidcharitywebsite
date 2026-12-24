import { useEffect, useState } from 'react'
import { get, post, put } from './api.js'
import { useToast, PageHead } from './ui.jsx'
import { FieldList } from './fields.jsx'
import { RECEIPT_FIELDS } from '../shared/sectionTypes.js'

// Donations paid (or tried) through SkipCash, newest first, and the state of the gateway's settings file.
const STATUS = {
  paid: ['مدفوع', '#1F7A4D'], pending: ['لم يكتمل', '#7E6124'], failed: ['فشل', '#A32020'], canceled: ['ملغي', '#6A6560'],
  refunded: ['مُسترد', '#003049'], review: ['يحتاج مراجعة', '#A32020'],
}
const KEY_NAMES = { client_id: 'Client ID', key_id: 'Key ID', key_secret: 'Key Secret', webhook_key: 'Webhook Key' }
const when = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) }
const money = n => `${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })} QAR`
const itemsText = d => d.items.map(i => `${i.name} (${i.amount})`).join(' + ')

function downloadCsv(list) {
  // a leading = + - @ would run as a formula in Excel
  const cell = v => { const s = String(v ?? ''); return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` }
  const rows = [['التاريخ', 'الحالة', 'المبلغ (QAR)', 'الاسم', 'الجوال', 'البريد', 'المشاريع', 'إهداء إلى', 'رقم سند القبض', 'الرقم المرجعي', 'رقم SkipCash', 'رقم Visa', 'تجريبي'],
    ...list.map(d => [when(d.created_at), STATUS[d.status]?.[0] || d.status, d.amount, d.name, d.phone, d.email, itemsText(d), d.gift?.to, d.receipt_no, d.ref, d.payment_id, d.visa_id, d.is_test ? 'نعم' : ''])]
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  a.download = 'التبرعات.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

const testing = () => /(?:^|; )eid_pay_test=1/.test(document.cookie)

function Gateway({ g }) {
  const [on, setOn] = useState(testing)
  const toggle = () => {
    document.cookie = `eid_pay_test=1; path=/; SameSite=Lax; max-age=${on ? 0 : 86400}`
    setOn(testing())
  }
  const live = g.state === 'ready' && g.mode === 'live'
  return (
    <div className="ad-card">
      <div className="ad-card-head"><h2>بوابة SkipCash: {live ? 'شغالة (دفع حقيقي)' : g.state === 'ready' ? 'وضع تجريبي' : 'غير مفعلة'}</h2></div>
      {live && <p className="ad-help">كل أزرار التبرع في الموقع بتستقبل دفع حقيقي.</p>}
      {g.state === 'ready' && !live && <>
        <p className="ad-help">الزوار لسه بيشوفوا إن الدفع غير مفعل. شغّل التجربة على المتصفح ده بس، وبعدها اتبرع من الموقع بكارت تجريبي. لما تخلص غيّر <b dir="ltr">sandbox</b> لـ <b dir="ltr">live</b> في ملف الإعدادات وحط بيانات الـ Production.</p>
        <button type="button" className="ad-btn ad-btn-primary" onClick={toggle}>{on ? 'إيقاف التجربة على المتصفح ده' : 'تشغيل التجربة على المتصفح ده'}</button>{' '}
        {on && <a className="ad-btn ad-btn-light" href="/donate" target="_blank" rel="noopener">افتح صفحة التبرعات</a>}
      </>}
      {g.state === 'missing' && <p className="ad-help">في cPanel افتح File Manager، وادخل فولدر الموقع ثم <b dir="ltr">api</b>. انسخ الملف <b dir="ltr">skipcash.sample.php</b> باسم <b dir="ltr">skipcash.php</b>، واكتب فيه بيانات SkipCash.</p>}
      {g.state === 'broken' && <p className="ad-error">ملف <b dir="ltr">api/skipcash.php</b> فيه غلطة في الكتابة. انسخ الملف النموذجي من جديد واكتب البيانات بين علامتي التنصيص.</p>}
      {g.state === 'incomplete' && <p className="ad-error">ناقص في ملف <b dir="ltr">api/skipcash.php</b>: <span dir="ltr">{g.missing.map(k => KEY_NAMES[k]).join(', ')}</span></p>}
    </div>
  )
}

// Signature, stamp and e-mail addresses of the receipts (سندات القبض).
const MAILBOX = {
  missing: 'السندات بتتبعت من السيرفر مباشرة، وده ممكن يوصلها للـ Spam. الأفضل تتبعت من صندوق بريد حقيقي: انسخ الملف api/smtp.sample.php باسم smtp.php واكتب فيه بيانات الصندوق.',
  broken: 'ملف api/smtp.php فيه غلطة في الكتابة. انسخ الملف النموذجي من جديد واكتب البيانات بين علامتي التنصيص.',
  incomplete: 'ملف api/smtp.php ناقص بيانات: راجع host وuser وpassword.',
}

function ReceiptSettings({ value, mailbox, onSaved }) {
  const toast = useToast()
  const [draft, setDraft] = useState(value)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try { onSaved(await put('/api/admin/receipt-settings', draft)); toast('تم حفظ إعدادات السند') }
    catch (e) { toast(e.message, 'error') } finally { setBusy(false) }
  }
  return (
    <details className="ad-card">
      <summary style={{ cursor: 'pointer', fontWeight: 700, minHeight: 28 }}>إعدادات سند القبض (التوقيع والختم والإيميل)</summary>
      <p className="ad-help">كل تبرع مدفوع بياخد رقم سند متسلسل لوحده. اسم المؤسسة والهاتف والعنوان ونص الترخيص بييجوا من «الإعدادات العامة».</p>
      <p className={!mailbox || mailbox.state === 'missing' || mailbox.state === 'ready' ? 'ad-help' : 'ad-error'}>{mailbox?.state === 'ready' ? <>السندات بتتبعت من صندوق البريد <bdi dir="ltr">{mailbox.user}</bdi>.</> : MAILBOX[mailbox?.state]}</p>
      <FieldList fields={RECEIPT_FIELDS} value={draft} onChange={setDraft} />
      <button type="button" className="ad-btn ad-btn-primary" style={{ marginTop: 14 }} disabled={busy} onClick={save}>{busy ? 'جارِ الحفظ…' : 'حفظ إعدادات السند'}</button>
    </details>
  )
}

export default function DonationsAdminPage() {
  const toast = useToast()
  const [data, setData] = useState(null)
  const [status, setStatus] = useState('')
  const [open, setOpen] = useState(null)
  const [busy, setBusy] = useState(null)

  const load = () => get('/api/admin/donations').then(setData).catch(e => toast(e.message, 'error'))
  useEffect(() => { load() }, [])
  if (!data) return <p>جارِ التحميل…</p>

  const list = data.donations.filter(d => !status || d.status === status)
  const check = async d => {
    setBusy(d.id)
    try {
      const n = await post(`/api/admin/donations/${d.id}/check`)
      toast(`الحالة عند SkipCash: ${STATUS[n.status]?.[0] || n.status}`)
      await load()
    } catch (e) { toast(e.message, 'error') } finally { setBusy(null) }
  }

  const sendReceipt = async d => {
    const email = window.prompt('ابعت سند القبض على الإيميل ده:', d.email || '')
    if (!email?.trim()) return
    setBusy(d.id)
    try {
      await post(`/api/admin/donations/${d.id}/receipt`, { email: email.trim() })
      toast('تم إرسال سند القبض')
      await load()
    } catch (e) { toast(e.message, 'error') } finally { setBusy(null) }
  }

  return (
    <>
      <PageHead title="التبرعات والدفع">
        <button type="button" className="ad-btn ad-btn-light" onClick={load}>تحديث</button>
        <button type="button" className="ad-btn ad-btn-primary" disabled={!list.length} onClick={() => downloadCsv(list)}>تحميل Excel (CSV)</button>
      </PageHead>
      <Gateway g={data.gateway} />
      <ReceiptSettings value={data.receipt || {}} mailbox={data.mailbox} onSaved={receipt => setData(x => ({ ...x, receipt }))} />

      <div className="ad-card" style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <div>إجمالي المدفوع: <strong>{money(data.paid_total)}</strong> من {data.paid_count} تبرع</div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <label className="ad-label" htmlFor="dn-status" style={{ margin: 0 }}>الحالة</label>
          <select id="dn-status" className="ad-input" style={{ width: 'auto', minWidth: 150 }} value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">الكل</option>
            {Object.entries(STATUS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </div>
      </div>

      {!list.length && <div className="ad-card"><p className="ad-help" style={{ margin: 0 }}>مفيش تبرعات هنا لسه.</p></div>}
      <div style={{ display: 'grid', gap: 10 }}>
        {list.map(d => {
          const [label, color] = STATUS[d.status] || [d.status, '#6A6560']
          const rows = [['المشاريع', itemsText(d)], ['الجوال', d.phone], ['البريد', d.email], ['إهداء', d.gift && [d.gift.occasion, `من ${d.gift.from} إلى ${d.gift.to}`, d.gift.phone, d.gift.message].filter(Boolean).join('\n')],
            ['وقت الدفع', d.paid_at && when(d.paid_at)], ['طريقة الدفع', d.card_type], ['رقم سند القبض', d.receipt_no], ['السند اتبعت بالإيميل', d.receipt_mailed_at && when(d.receipt_mailed_at)], ['الرقم المرجعي', d.ref], ['رقم SkipCash', d.payment_id], ['رقم Visa', d.visa_id]].filter(r => r[1])
          return (
            <div key={d.id} className="ad-card" style={{ padding: 0, margin: 0 }}>
              <button type="button" onClick={() => setOpen(open === d.id ? null : d.id)} aria-expanded={open === d.id}
                style={{ all: 'unset', boxSizing: 'border-box', cursor: 'pointer', display: 'flex', gap: 12, alignItems: 'center', width: '100%', padding: '14px 18px', minHeight: 44, flexWrap: 'wrap' }}>
                <strong style={{ flex: '1 1 180px' }}>{d.name}</strong>
                <strong>{money(d.amount)}</strong>
                <span style={{ color, fontWeight: 700, fontSize: 14 }}>{label}{d.is_test && ' (تجريبي)'}</span>
                {d.receipt_no && <span className="ad-help" dir="ltr" style={{ margin: 0 }}>{d.receipt_no}</span>}
                <span className="ad-help" style={{ margin: 0 }}>{when(d.created_at)}</span>
              </button>
              {open === d.id && (
                <div style={{ padding: '0 18px 16px', borderTop: '1px solid #EAE7E2' }}>
                  {d.status === 'review' && <p className="ad-error">المبلغ المدفوع عند SkipCash مختلف عن المبلغ المسجل هنا. راجع العملية في لوحة التاجر.</p>}
                  <dl style={{ display: 'grid', gridTemplateColumns: 'minmax(100px, 160px) 1fr', gap: '8px 16px', margin: '14px 0' }}>
                    {rows.map(([k, v]) => (
                      <div key={k} style={{ display: 'contents' }}>
                        <dt style={{ fontWeight: 700, color: '#5A5450' }}>{k}</dt>
                        <dd style={{ margin: 0, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}><bdi dir={/[\u0600-\u06FF]/.test(v) ? 'rtl' : 'ltr'}>{v}</bdi></dd>
                      </div>
                    ))}
                  </dl>
                  {d.receipt_no && ['paid', 'refunded'].includes(d.status) && <>
                    <a className="ad-btn ad-btn-primary" href={`/pay/receipt?ref=${d.ref}`} target="_blank" rel="noopener">افتح سند القبض واطبعه</a>{' '}
                    <button type="button" className="ad-btn ad-btn-light" disabled={busy === d.id} onClick={() => sendReceipt(d)}>{busy === d.id ? 'لحظة…' : 'ابعت السند بالإيميل'}</button>
                  </>}
                  {['pending', 'failed', 'canceled'].includes(d.status) && d.payment_id &&
                    <button type="button" className="ad-btn ad-btn-light" disabled={busy === d.id} onClick={() => check(d)}>{busy === d.id ? 'لحظة…' : 'اسأل SkipCash عن الحالة'}</button>}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
