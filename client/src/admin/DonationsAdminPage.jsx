import { useEffect, useState } from 'react'
import { get, put } from './api.js'
import { useToast, PageHead } from './ui.jsx'
import { FieldList } from './fields.jsx'
import { RECEIPT_FIELDS } from '../shared/sectionTypes.js'
import DonationReports from './DonationReports.jsx'
import DonationPayments from './DonationPayments.jsx'
import DonationProjects from './DonationProjects.jsx'
import { PERIODS, today } from './donationTools.js'

// Donations: reports, payments and projects for a chosen period, and the settings of the gateway and receipts.
const KEY_NAMES = { client_id: 'Client ID', key_id: 'Key ID', key_secret: 'Key Secret', webhook_key: 'Webhook Key' }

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

function Settings({ reload }) {
  const toast = useToast()
  const [data, setData] = useState(null)
  useEffect(() => { get('/api/admin/donations').then(setData).catch(e => toast(e.message, 'error')) }, [reload])
  if (!data) return <p>جارِ التحميل…</p>
  return (
    <>
      <Gateway g={data.gateway} />
      <ReceiptSettings value={data.receipt || {}} mailbox={data.mailbox} onSaved={receipt => setData(x => ({ ...x, receipt }))} />
    </>
  )
}

const TABS = [['reports', 'التقارير'], ['payments', 'عمليات الدفع'], ['projects', 'المشاريع'], ['settings', 'إعدادات الدفع والسندات']]
const NO_FILTERS = { q: '', status: '', project: '', page: 1 }

export default function DonationsAdminPage() {
  const [tab, setTab] = useState('reports')
  const [period, setPeriod] = useState('30')
  const [range, setRange] = useState(PERIODS[1][2])
  const [test, setTest] = useState(false)
  const [filters, setFilters] = useState(NO_FILTERS)
  const [reload, setReload] = useState(0)
  const [info, setInfo] = useState(null) // the last report, for the gateway's state

  const changeRange = r => { setRange(r); setFilters(f => ({ ...f, page: 1 })) }
  const choose = ([key, , make]) => { setPeriod(key); changeRange(make()) }
  // typing a date can pass through dates that make no period; those wait until both ends fit
  const custom = (k, v) => {
    setPeriod('custom')
    const r = { ...range, [k]: v }
    if (r.from && r.to && r.from > r.to) r[k === 'from' ? 'to' : 'from'] = v
    changeRange(r)
  }
  const showPayments = f => { setFilters({ ...NO_FILTERS, ...f }); setTab('payments'); window.scrollTo(0, 0) }

  return (
    <>
      <PageHead title="التبرعات والدفع">
        <button type="button" className="ad-btn ad-btn-light" onClick={() => setReload(n => n + 1)}>تحديث</button>
      </PageHead>
      <nav className="dr-tabs" aria-label="أقسام التبرعات">
        {TABS.map(([k, label]) => <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>{label}</button>)}
      </nav>

      {tab !== 'settings' && (
        <div className="ad-card dr-controls">
          <div className="dr-toggle" role="group" aria-label="الفترة">
            {PERIODS.map(p => <button key={p[0]} type="button" aria-pressed={period === p[0]} onClick={() => choose(p)}>{p[1]}</button>)}
          </div>
          <label className="ad-label">من<input type="date" className="ad-input" max={today()} value={range.from} onChange={e => custom('from', e.target.value)} /></label>
          <label className="ad-label">إلى<input type="date" className="ad-input" value={range.to} onChange={e => custom('to', e.target.value)} /></label>
          <label className="ad-label">العمليات
            <select className="ad-input" value={test ? '1' : ''} onChange={e => { setTest(e.target.value === '1'); setFilters(NO_FILTERS) }}>
              <option value="">حقيقية</option><option value="1">تجريبية</option>
            </select>
          </label>
        </div>
      )}
      {tab !== 'settings' && test && <p className="dr-alert ad-card">الأرقام دي لعمليات تجريبية: مفيش فلوس حقيقية اتدفعت.</p>}
      {tab === 'reports' && !test && info && !info.has_live && (
        <div className="dr-alert ad-card">
          <span>{info.gateway.state === 'ready' && info.gateway.mode === 'live' ? 'الدفع الحقيقي شغال، ولسه مفيش عمليات.' : 'الدفع الحقيقي لسه مش مفعل، عشان كده الأرقام صفر.'}</span>
          {info.has_test ? <button type="button" className="ad-btn ad-btn-light" onClick={() => setTest(true)}>اعرض العمليات التجريبية</button>
            : <button type="button" className="ad-btn ad-btn-light" onClick={() => setTab('settings')}>إعدادات الدفع</button>}
        </div>
      )}

      {tab === 'reports' && <DonationReports range={range} test={test} reload={reload} onLoaded={setInfo} onPayments={showPayments} />}
      {tab === 'payments' && <DonationPayments range={range} test={test} reload={reload} filters={filters} setFilters={setFilters} />}
      {tab === 'projects' && <DonationProjects range={range} test={test} reload={reload} onPayments={showPayments} />}
      {tab === 'settings' && <Settings reload={reload} />}
    </>
  )
}
