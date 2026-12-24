// Checkout (/pay): every donate button on the site lands here with ?amount=…&campaign=… The donor adds their name and
// phone, then goes to SkipCash's payment page. /pay/result is where SkipCash sends them back.
import { useEffect, useState } from 'react'
import { useLang } from './lang.jsx'
import { cartKey, removeFromCart } from './cart.js'
import { accountCall, keepDetails, dropDetails } from './account.js'
import { ReceiptEmail, receiptDate } from './ReceiptPage.jsx'
import { Lock, Check, M, MD } from '../shared/icons.jsx'

const TXT = {
  title: ['إتمام التبرع', 'Complete your donation'],
  details: ['بيانات المتبرع', 'Your details'],
  first: ['الاسم الأول', 'First name'],
  last: ['اسم العائلة', 'Last name'],
  phone: ['رقم الجوال', 'Mobile number'],
  phoneHelp: ['خارج قطر: اكتب الرقم مع مفتاح الدولة، مثال ⁦+201001234567⁩', 'Outside Qatar, include the country code, e.g. +201001234567'],
  email: ['البريد الإلكتروني (اختياري)', 'Email (optional)'],
  emailHelp: ['اكتبه ليصلك سند القبض فور إتمام التبرع.', 'Add it to receive your receipt as soon as you donate.'],
  mode: ['طريقة التبرع', 'How would you like to donate?'],
  asGuest: ['تبرع كزائر', 'As a guest'],
  asNew: ['إنشاء حساب', 'Create an account'],
  asMember: ['لدي حساب', 'I have an account'],
  guestHint: ['بدون تسجيل. اكتب بياناتك وانتقل للدفع مباشرة.', 'No sign-up. Enter your details and go straight to payment.'],
  newHint: ['نحفظ لك تبرعاتك وسنداتها في صفحة واحدة، ولا تكتب بياناتك في كل مرة.', 'We keep your donations and receipts on one page, and you will not need to retype your details.'],
  memberHint: ['سجّل الدخول ليُضاف هذا التبرع إلى حسابك.', 'Sign in to add this donation to your account.'],
  emailNeeded: ['البريد الإلكتروني', 'Email'],
  password: ['كلمة المرور', 'Password'],
  passwordHelp: ['8 أحرف على الأقل', 'At least 8 characters'],
  login: ['تسجيل الدخول', 'Sign in'],
  loginFirst: ['سجّل الدخول أولًا', 'Sign in first'],
  forgot: ['نسيت كلمة المرور؟', 'Forgot your password?'],
  signedIn: ['سيُضاف هذا التبرع إلى حسابك:', 'This donation will be added to your account:'],
  notYou: ['ليس حسابك؟ تسجيل الخروج', 'Not you? Sign out'],
  inAccount: ['هذا التبرع محفوظ في حسابك.', 'This donation is saved in your account.'],
  myDonations: ['كل تبرعاتي', 'All my donations'],
  keep: ['أنشئ حسابًا وسنحفظ فيه هذا التبرع وسنده، ومعه تبرعاتك القادمة.', 'Create an account and we will keep this donation and its receipt there, along with your future ones.'],
  summary: ['ملخص التبرع', 'Donation summary'],
  general: ['تبرع عام', 'General donation'],
  gift: ['إهداء إلى', 'A gift to'],
  total: ['الإجمالي', 'Total'],
  pay: ['ادفع الآن', 'Pay now'],
  payOnce: ['ادفع مرة واحدة', 'Pay once'],
  busy: ['جارِ التحويل لصفحة الدفع…', 'Taking you to the payment page…'],
  monthly: ['التبرع الشهري غير متاح إلكترونيًا حاليًا. إذا أكملت سيُخصم المبلغ مرة واحدة فقط ولن يتكرر.', 'Monthly donations are not available online yet. If you continue you will be charged once only.'],
  off: ['بوابة الدفع غير مفعلة بعد', 'Online payment is not available yet'],
  none: ['لم يتم اختيار مبلغ للتبرع.', 'No donation amount was chosen.'],
  browse: ['تصفح المشاريع', 'Browse projects'],
  test: ['وضع تجريبي: لن يتم خصم أي مبلغ حقيقي.', 'Test mode: no real money will be charged.'],
  secure: ['ستدفع على صفحة SkipCash الآمنة، وبيانات بطاقتك لا تمر على موقعنا.', 'You pay on SkipCash’s secure page. Your card details never reach our site.'],
  failedNet: ['تعذر الاتصال، حاول مرة أخرى.', 'Connection failed, please try again.'],
  checking: ['جارِ التأكد من عملية الدفع…', 'Checking your payment…'],
  paid: ['تقبّل الله منك، وصل تبرعك', 'Thank you, your donation was received'],
  paidSub: ['جزاك الله خيرًا وجعله في ميزان حسناتك.', 'May it be rewarded many times over.'],
  notPaid: ['لم تكتمل عملية الدفع', 'The payment was not completed'],
  notPaidSub: ['لم يُسجَّل تبرعك. يمكنك المحاولة مرة أخرى.', 'Your donation was not recorded. You can try again.'],
  refunded: ['تم رد مبلغ هذا التبرع', 'This donation was refunded'],
  pending: ['لم يصلنا تأكيد الدفع بعد', 'Your payment is not confirmed yet'],
  pendingSub: ['إذا أتممت الدفع فلا تدفع مرة أخرى. أعد فتح هذه الصفحة بعد دقائق، أو تواصل معنا بالرقم المرجعي.', 'If you have paid, please do not pay again. Reopen this page in a few minutes, or contact us with the reference.'],
  unknown: ['لم نعثر على عملية التبرع', 'We could not find this donation'],
  recheck: ['تحقق مرة أخرى', 'Check again'],
  retry: ['حاول مرة أخرى', 'Try again'],
  home: ['العودة للرئيسية', 'Back to home'],
  ref: ['الرقم المرجعي', 'Reference'],
  receiptNo: ['رقم سند القبض', 'Receipt no.'],
  date: ['التاريخ', 'Date'],
  receipt: ['عرض سند القبض وطباعته', 'View and print the receipt'],
  card: ['افتح بطاقة الإهداء وأرسلها', 'Open the gift card to send it'],
}
const useL = () => { const { lang } = useLang(); return k => TXT[k][lang === 'en' ? 1 : 0] }
const fmt = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })

// The payment under way, so the result page still knows it if SkipCash's return link carries no id.
const KEY = 'ec-pay'
const remember = v => { try { localStorage.setItem(KEY, JSON.stringify(v)) } catch { /* private mode */ } }
const recall = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') } catch { return null } }

function readOrder() {
  const p = new URLSearchParams(window.location.search)
  const amount = Number(p.get('amount')) || 0
  const category = p.get('category') || ''
  const fromCart = p.has('items')
  // items = "12:100,general:زكاة:50": split only where a new "id:" starts, as a category may hold commas
  const items = fromCart
    ? p.get('items').split(/,(?=\d+:|general(?::|$))/).map(s => { const i = s.lastIndexOf(':'); return { id: s.slice(0, i), amount: Number(s.slice(i + 1)) } })
    : [{ id: /^\d+$/.test(p.get('campaign') || '') ? p.get('campaign') : category ? `general:${category}` : 'general', amount }]
  let card = ''
  try { card = new URL(p.get('gift_card')).searchParams.get('g') || '' } catch { /* not a gift */ }
  const gift = p.get('gift') === '1' ? { occasion: p.get('occasion') || '', from: p.get('gift_from') || '', to: p.get('gift_to') || '', phone: p.get('gift_phone') || '', message: p.get('gift_message') || '', card } : null
  return { amount, category, items, fromCart, gift, type: p.get('type') === 'monthly' ? 'monthly' : 'once' }
}

const detailsOf = d => ({ first_name: d?.first_name || '', last_name: d?.last_name || '', phone: d?.phone || '', email: d?.email || '' })

const Banner = ({ children }) => <p className="ec-pay-note" role="note">{children}</p>

export default function PayPage({ pay, initialDonor }) {
  const { lang } = useLang()
  const L = useL()
  const [order] = useState(readOrder)
  const [donor, setDonor] = useState(initialDonor)
  const [mode, setMode] = useState('guest') // guest | new | member, while nobody is signed in
  const [f, setF] = useState({ ...detailsOf(initialDonor), password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const member = !donor && mode === 'member'
  const creating = !donor && mode === 'new'
  const signedIn = d => { setDonor(d); setF({ ...detailsOf(d), password: '' }) }

  // Coming back with the browser's Back button restores the page as it was left: busy.
  useEffect(() => {
    const show = e => { if (e.persisted) setBusy(false) }
    window.addEventListener('pageshow', show)
    return () => window.removeEventListener('pageshow', show)
  }, [])

  const submit = async e => {
    e.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    const { password, ...details } = f
    try {
      if (member) { signedIn((await accountCall('POST', '/login', { email: f.email, password }, L('failedNet'))).donor); setBusy(false); return }
      if (creating) signedIn((await accountCall('POST', '/register', { ...f, lang }, L('failedNet'))).donor)
    } catch (err) { setError(err.message); setBusy(false); return }
    try {
      const res = await fetch('/api/pay', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...details, lang, type: 'once', amount: order.amount, category: order.category, items: order.items, gift: order.gift }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { setError(d.error || L('failedNet')); setBusy(false); return }
      if (donor || creating) dropDetails()
      else keepDetails(details)
      remember({ ref: d.ref, back: window.location.search, cart: order.fromCart ? order.items.map(i => cartKey(i.id, order.type)) : [] })
      window.location.href = d.pay_url
    } catch { setError(L('failedNet')); setBusy(false) }
  }

  const logout = async () => {
    setError('')
    try { await accountCall('POST', '/logout', {}, L('failedNet')); setDonor(null); setMode('guest'); setF({ ...detailsOf(null), password: '' }) } catch (err) { setError(err.message) }
  }

  const input = (k, props) => (
    <label className={props.wide ? 'ec-gf-wide' : ''}>{L(props.label)}
      <input className="ec-field" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} {...props.input} />
      {props.help && <small id={`pay-${k}-help`}>{props.help}</small>}
    </label>
  )

  if (!pay.enabled || !(order.amount > 0)) return (
    <section className="ec-notfound">
      <h1 className="ec-cart-title">{L('title')}</h1>
      <p>{L(pay.enabled ? 'none' : 'off')}</p>
      <a className="ec-btn-primary" href="/donate">{L('browse')}</a>
    </section>
  )

  const names = order.fromCart ? order.category.split(' | ') : [order.category]
  return (
    <section className="ec-cart-wrap">
      <div className="ec-inner">
        <h1 className="ec-cart-title">{L('title')}</h1>
        {pay.test && <Banner>{L('test')}</Banner>}
        <form className="ec-cart-grid" onSubmit={submit}>
          <div className="ec-dn-card">
            <div className="ec-dn-card-head"><h2>{L('details')}</h2></div>
            <div className="ec-dn-card-body">
              {donor ? (
                <p className="ec-ac-hint">{L('signedIn')} <bdi dir="ltr"><b>{donor.email}</b></bdi> <button type="button" className="ec-cart-link" onClick={logout}>{L('notYou')}</button></p>
              ) : (
                <>
                  <fieldset className="ec-ac-modes" aria-label={L('mode')}>
                    {[['guest', 'asGuest'], ['new', 'asNew'], ['member', 'asMember']].map(([v, k]) => (
                      <label key={v}><input type="radio" name="pay-mode" checked={mode === v} onChange={() => { setMode(v); setError('') }} /><span>{L(k)}</span></label>
                    ))}
                  </fieldset>
                  <p className="ec-ac-hint">{L(`${mode}Hint`)}</p>
                </>
              )}
              <div className="ec-gf-fields">
              {member ? <>
                {input('email', { label: 'emailNeeded', wide: true, input: { required: true, type: 'email', dir: 'ltr', maxLength: 190, autoComplete: 'username' } })}
                {input('password', { label: 'password', wide: true, input: { required: true, type: 'password', dir: 'ltr', maxLength: 200, autoComplete: 'current-password' } })}
                <div className="ec-gf-wide">
                  <button type="submit" className="ec-btn-primary ec-ac-submit" disabled={busy}>{L('login')}</button>
                  <a className="ec-cart-link" href="/account#forgot" target="_blank" rel="noopener">{L('forgot')}</a>
                  {error && <p role="alert" className="ec-dn-notice">{error}</p>}
                </div>
              </> : <>
              {input('first_name', { label: 'first', input: { required: true, maxLength: 60, autoComplete: 'given-name' } })}
              {input('last_name', { label: 'last', input: { required: true, maxLength: 60, autoComplete: 'family-name' } })}
              {input('phone', { label: 'phone', wide: true, help: L('phoneHelp'), input: { required: true, type: 'tel', dir: 'ltr', inputMode: 'tel', maxLength: 20, autoComplete: 'tel', 'aria-describedby': 'pay-phone-help' } })}
              {input('email', { label: creating ? 'emailNeeded' : 'email', wide: true, help: L('emailHelp'), input: { required: creating, type: 'email', dir: 'ltr', maxLength: 190, autoComplete: 'email', 'aria-describedby': 'pay-email-help' } })}
              {creating && input('password', { label: 'password', wide: true, help: L('passwordHelp'), input: { required: true, type: 'password', dir: 'ltr', minLength: 8, maxLength: 200, autoComplete: 'new-password', 'aria-describedby': 'pay-password-help' } })}
              </>}
              </div>
            </div>
          </div>

          <aside className="ec-dn-card ec-cart-summary" aria-labelledby="pay-summary">
            <div className="ec-dn-card-head"><h2 id="pay-summary">{L('summary')}</h2></div>
            <div className="ec-dn-card-body">
              {order.items.map((i, n) => (
                <div key={n} className="ec-cart-line"><span>{names[n] || L('general')}</span><span>{fmt(i.amount)} QAR</span></div>
              ))}
              {order.gift && <div className="ec-cart-line"><span>{L('gift')} {order.gift.to}</span></div>}
              <div className="ec-dn-total"><span>{L('total')}</span><strong>{fmt(order.amount)} QAR</strong></div>
              {order.type === 'monthly' && <Banner>{L('monthly')}</Banner>}
              <button type="submit" disabled={busy || member} className="ec-btn-primary" style={{ width: '100%', padding: 15, fontSize: 17, borderRadius: 12, opacity: busy || member ? 0.7 : 1, background: `linear-gradient(135deg,${M},${MD})` }}>
                {member ? L('loginFirst') : busy ? L('busy') : L(order.type === 'monthly' ? 'payOnce' : 'pay')}
              </button>
              {error && !member && <p role="alert" className="ec-dn-notice">{error}</p>}
              <p className="ec-dn-secure"><Lock /> {L('secure')}</p>
            </div>
          </aside>
        </form>
      </div>
    </section>
  )
}

export function PayResult({ donor }) {
  const L = useL()
  const [saved] = useState(recall)
  const [d, setD] = useState(null)
  const [round, setRound] = useState(0)

  useEffect(() => {
    let stop = false
    let timer
    // The id in the link wins; the remembered reference is only for a return link without one.
    const q = new URLSearchParams(window.location.search)
    const ask = new URLSearchParams()
    if (q.get('id')) ask.set('id', q.get('id'))
    else if (saved?.ref) ask.set('ref', saved.ref)
    const load = async tries => {
      let r
      try {
        const res = await fetch(`/api/pay/status?${ask}`)
        r = res.ok ? await res.json() : { status: res.status === 404 ? 'unknown' : 'pending' }
      } catch { r = { status: 'pending' } }
      if (stop) return
      if (r.status === 'pending' && tries > 0) { timer = setTimeout(() => load(tries - 1), 3000); return }
      if (r.status === 'paid' && saved?.ref === r.ref) {
        saved.cart?.forEach(removeFromCart)
        remember({ ref: r.ref })
      }
      setD(r)
    }
    setD(null)
    load(5)
    return () => { stop = true; clearTimeout(timer) }
  }, [round])

  if (!d) return <section className="ec-notfound" role="status"><p>{L('checking')}</p></section>

  const paid = d.status === 'paid'
  const lost = d.status === 'failed' || d.status === 'canceled'
  const title = paid ? 'paid' : lost ? 'notPaid' : d.status === 'refunded' ? 'refunded' : d.status === 'unknown' ? 'unknown' : 'pending'
  const sub = paid ? 'paidSub' : lost ? 'notPaidSub' : d.status === 'pending' ? 'pendingSub' : ''
  const ref = d.ref || saved?.ref
  const back = saved?.back && saved.ref === d.ref ? `/pay${saved.back}` : '/donate'
  return (
    <section className="ec-notfound ec-pay-result" role="status">
      {d.test && <Banner>{L('test')}</Banner>}
      {paid && <span className="ec-pay-tick"><Check /></span>}
      <h1 className="ec-cart-title">{L(title)}</h1>
      {sub && <p>{L(sub)}</p>}
      {(d.items || ref) && (
        <div className="ec-dn-card"><div className="ec-dn-card-body">
          {(d.items || []).map((i, n) => <div key={n} className="ec-cart-line"><span>{i.name}</span><span>{fmt(i.amount)} QAR</span></div>)}
          {d.amount > 0 && <div className="ec-dn-total"><span>{L('total')}</span><strong>{fmt(d.amount)} QAR</strong></div>}
          {d.receipt_no && <div className="ec-cart-line"><span>{L('receiptNo')}</span><span dir="ltr">{d.receipt_no}</span></div>}
          {d.receipt_no && <div className="ec-cart-line"><span>{L('date')}</span><span dir="ltr">{receiptDate(d.paid_at)}</span></div>}
          {ref && <div className="ec-cart-line"><span>{L('ref')}</span><span dir="ltr">{ref}</span></div>}
        </div></div>
      )}
      {d.receipt_no && <ReceiptEmail donation={d.ref} sent={d.receipt_mailed} />}
      {paid && d.in_account && <div className="ec-ac-save"><p>{L('inAccount')}</p><a className="ec-btn-outline" href="/account">{L('myDonations')}</a></div>}
      {paid && !donor && saved?.ref === d.ref && <div className="ec-ac-save"><p>{L('keep')}</p><a className="ec-btn-outline" href="/account#register">{L('asNew')}</a></div>}
      <div className="ec-gf-view-actions">
        {d.receipt_no && <a className="ec-btn-primary" href={`/pay/receipt?ref=${d.ref}`}>{L('receipt')}</a>}
        {paid && d.gift_card && <a className={d.receipt_no ? 'ec-btn-outline' : 'ec-btn-primary'} href={`/gift/card?g=${d.gift_card}`}>{L('card')}</a>}
        {lost && <a className="ec-btn-primary" href={back}>{L('retry')}</a>}
        {d.status === 'pending' && <button type="button" className="ec-btn-primary" onClick={() => setRound(n => n + 1)}>{L('recheck')}</button>}
        <a className="ec-btn-outline" href="/">{L('home')}</a>
      </div>
    </section>
  )
}
