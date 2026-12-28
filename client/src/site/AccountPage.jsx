// The donor's account (/account): sign in, create an account or reset the password; then every donation of the account
// with its receipt, and the donor's details. E-mailed links open /account#verify=… and /account#reset=…
import { useEffect, useState } from 'react'
import { useLang } from './lang.jsx'
import { accountCall, keptDetails, dropDetails } from './account.js'
import { receiptDate } from './ReceiptPage.jsx'
import { N } from '../shared/icons.jsx'

const TXT = {
  account: ['حسابي', 'My account'],
  login: ['تسجيل الدخول', 'Sign in'],
  register: ['إنشاء حساب', 'Create an account'],
  intro: ['تابع كل تبرعاتك وسنداتك من مكان واحد.', 'Follow all your donations and receipts in one place.'],
  guest: ['الحساب اختياري، ويمكنك دائمًا التبرع كزائر.', 'An account is optional. You can always donate as a guest.'],
  first: ['الاسم الأول', 'First name'],
  last: ['اسم العائلة', 'Last name'],
  phone: ['رقم الجوال', 'Mobile number'],
  phoneHelp: ['خارج قطر: اكتب الرقم مع مفتاح الدولة، مثال ⁦+201001234567⁩', 'Outside Qatar, include the country code, e.g. +201001234567'],
  email: ['البريد الإلكتروني', 'Email'],
  password: ['كلمة المرور', 'Password'],
  newPassword: ['كلمة المرور الجديدة', 'New password'],
  currentPassword: ['كلمة المرور الحالية', 'Current password'],
  passwordHelp: ['8 أحرف على الأقل', 'At least 8 characters'],
  forgot: ['نسيت كلمة المرور؟', 'Forgot your password?'],
  forgotSub: ['اكتب بريدك وسنرسل لك رابطًا لاختيار كلمة مرور جديدة.', 'Enter your email and we will send you a link to choose a new password.'],
  sendLink: ['أرسل الرابط', 'Send the link'],
  linkSent: ['إن كان لهذا البريد حساب فسيصلك رابط خلال دقائق. إن لم تجده فراجع البريد غير الهام (Spam).', 'If this email has an account, a link will arrive within minutes. If you cannot find it, check your spam folder.'],
  back: ['العودة لتسجيل الدخول', 'Back to sign in'],
  reset: ['اختر كلمة مرور جديدة', 'Choose a new password'],
  save: ['حفظ', 'Save'],
  busy: ['لحظة من فضلك…', 'One moment…'],
  failed: ['تعذر الاتصال، حاول مرة أخرى.', 'Connection failed, please try again.'],
  hello: ['أهلًا', 'Welcome,'],
  logout: ['تسجيل الخروج', 'Sign out'],
  total: ['إجمالي التبرعات', 'Total donated'],
  count: ['عدد التبرعات', 'Donations'],
  lastOne: ['آخر تبرع', 'Latest donation'],
  donations: ['تبرعاتي', 'My donations'],
  allYears: ['كل السنوات', 'All years'],
  year: ['السنة', 'Year'],
  none: ['لا توجد تبرعات في حسابك بعد.', 'There are no donations in your account yet.'],
  noneSub: ['أي تبرع تقدمه وأنت مسجل الدخول سيظهر هنا مع سند القبض.', 'Any donation you make while signed in will appear here with its receipt.'],
  browse: ['تصفح المشاريع', 'Browse projects'],
  paid: ['مدفوع', 'Paid'],
  refunded: ['تم رد المبلغ', 'Refunded'],
  pending: ['لم يتأكد الدفع', 'Not confirmed'],
  test: ['تجريبي', 'Test'],
  receipt: ['سند القبض', 'Receipt'],
  check: ['تحقق من الدفع', 'Check the payment'],
  again: ['تبرع مرة أخرى', 'Donate again'],
  giftTo: ['إهداء إلى', 'A gift to'],
  giftCard: ['بطاقة الإهداء', 'Gift card'],
  verifyTitle: ['أكّد بريدك الإلكتروني', 'Confirm your email'],
  verifySub: ['أرسلنا رابطًا إلى بريدك. بعد التأكيد ستظهر هنا تبرعاتك السابقة المسجلة بنفس البريد. إن لم تجد الرسالة فراجع البريد غير الهام (Spam).', 'We sent a link to your email. Once confirmed, earlier donations made with the same email will appear here. If you cannot find it, check your spam folder.'],
  resend: ['أرسل الرابط مرة أخرى', 'Send the link again'],
  resent: ['تم إرسال الرابط.', 'The link was sent.'],
  verified: ['تم تأكيد بريدك، وأضفنا إلى حسابك أي تبرعات سابقة مسجلة به.', 'Your email is confirmed, and any earlier donations made with it are now in your account.'],
  verifyLogin: ['سجّل الدخول لإكمال تأكيد بريدك.', 'Sign in to finish confirming your email.'],
  details: ['بياناتي', 'My details'],
  emailChange: ['اكتب كلمة المرور الحالية لتأكيد تغيير البريد', 'Enter your current password to change the email'],
  saved: ['تم الحفظ.', 'Saved.'],
  changePassword: ['تغيير كلمة المرور', 'Change password'],
  passwordSaved: ['تم تغيير كلمة المرور، وتم تسجيل الخروج من الأجهزة الأخرى.', 'Your password was changed, and other devices were signed out.'],
}
const useL = () => { const { lang } = useLang(); return k => TXT[k][lang === 'en' ? 1 : 0] }
const fmt = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })

export function AccountButton() {
  const L = useL()
  return (
    <a href="/account" className="ec-cart-btn" aria-label={L('account')} title={L('account')}>
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke={N} strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 20.5c.8-4 4-6 8-6s7.2 2 8 6" /></svg>
    </a>
  )
}

export function Field({ label, help, wide = true, value, onChange, ...input }) {
  return (
    <label className={wide ? 'ec-gf-wide' : ''}>{label}
      <input className="ec-field" required value={value} onChange={e => onChange(e.target.value)} {...input} />
      {help && <small>{help}</small>}
    </label>
  )
}

/** A form's state: values, error, busy, and a submit handler that runs one API call at a time. */
function useForm(initial) {
  const L = useL()
  const [f, setF] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const bind = k => ({ value: f[k], onChange: v => setF(x => ({ ...x, [k]: v })) })
  const run = fn => async e => {
    e.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    try { await fn(f) } catch (err) { setError(err.message || L('failed')) }
    setBusy(false)
  }
  return { f, setF, bind, run, error, busy, setError }
}

const Submit = ({ form, children }) => {
  const L = useL()
  return (
    <div className="ec-gf-wide">
      <button type="submit" className="ec-btn-primary ec-ac-submit" disabled={form.busy}>{form.busy ? L('busy') : children}</button>
      {form.error && <p role="alert" className="ec-dn-notice">{form.error}</p>}
    </div>
  )
}

const readHash = () => { const [k, v] = window.location.hash.slice(1).split('='); return ['register', 'forgot', 'reset', 'verify'].includes(k) ? { k, v: v || '' } : { k: 'login', v: '' } }
const clearHash = () => window.history.replaceState(null, '', '/account')

export default function AccountPage({ initial }) {
  const L = useL()
  const [data, setData] = useState(initial) // { donor, donations }
  const [hash, setHash] = useState(readHash)
  const [note, setNote] = useState(null) // { ok, text }

  useEffect(() => {
    const on = () => setHash(readHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])

  // The link in the confirmation e-mail; without a sign-in it waits until the donor signs in.
  useEffect(() => {
    if (hash.k !== 'verify' || !data.donor) return
    let stop = false
    accountCall('POST', '/verify', { token: hash.v }, L('failed'))
      .then(d => { if (!stop) { setData(d); setNote({ ok: true, text: 'verified' }) } })
      .catch(e => { if (!stop) setNote({ ok: false, message: e.message }) })
      .finally(() => { if (!stop) { clearHash(); setHash({ k: 'login', v: '' }) } })
    return () => { stop = true }
  }, [hash, data.donor?.email])

  const signedIn = d => { dropDetails(); setData(d); if (hash.k !== 'verify') { clearHash(); setHash({ k: 'login', v: '' }) } }

  if (hash.k === 'reset') return <Shell title={L('reset')}><Reset token={hash.v} onDone={signedIn} /></Shell>
  if (!data.donor) {
    if (hash.k === 'forgot') return <Shell title={L('forgot')}><Forgot /></Shell>
    return (
      <Shell title={L(hash.k === 'register' ? 'register' : 'login')} sub={L('intro')}>
        <nav className="ec-ac-tabs" aria-label={L('account')}>
          <a href="#login" aria-current={hash.k !== 'register' ? 'page' : undefined}>{L('login')}</a>
          <a href="#register" aria-current={hash.k === 'register' ? 'page' : undefined}>{L('register')}</a>
        </nav>
        {hash.k === 'verify' && <p className="ec-pay-note" role="status">{L('verifyLogin')}</p>}
        {hash.k === 'register' ? <Register onDone={signedIn} /> : <Login onDone={signedIn} />}
        <p className="ec-ac-foot">{L('guest')}</p>
      </Shell>
    )
  }
  return <Dashboard data={data} setData={setData} note={note} />
}

function Shell({ title, sub, children }) {
  return (
    <section className="ec-ac-shell">
      <h1 className="ec-cart-title">{title}</h1>
      {sub && <p>{sub}</p>}
      <div className="ec-dn-card"><div className="ec-dn-card-body">{children}</div></div>
    </section>
  )
}

function Login({ onDone }) {
  const L = useL()
  const form = useForm({ email: '', password: '' })
  return (
    <form className="ec-gf-fields" onSubmit={form.run(async f => onDone(await accountCall('POST', '/login', f, L('failed'))))}>
      <Field label={L('email')} type="email" dir="ltr" autoComplete="username" maxLength={190} {...form.bind('email')} />
      <Field label={L('password')} type="password" dir="ltr" autoComplete="current-password" maxLength={200} {...form.bind('password')} />
      <Submit form={form}>{L('login')}</Submit>
      <a className="ec-cart-link ec-gf-wide" href="#forgot">{L('forgot')}</a>
    </form>
  )
}

function Register({ onDone }) {
  const { lang } = useLang()
  const L = useL()
  const form = useForm(() => ({ first_name: '', last_name: '', phone: '', email: '', ...keptDetails(), password: '' }))
  return (
    <form className="ec-gf-fields" onSubmit={form.run(async f => onDone(await accountCall('POST', '/register', { ...f, lang }, L('failed'))))}>
      <Field label={L('first')} wide={false} autoComplete="given-name" maxLength={60} {...form.bind('first_name')} />
      <Field label={L('last')} wide={false} autoComplete="family-name" maxLength={60} {...form.bind('last_name')} />
      <Field label={L('phone')} help={L('phoneHelp')} type="tel" dir="ltr" autoComplete="tel" maxLength={20} {...form.bind('phone')} />
      <Field label={L('email')} type="email" dir="ltr" autoComplete="username" maxLength={190} {...form.bind('email')} />
      <Field label={L('password')} help={L('passwordHelp')} type="password" dir="ltr" autoComplete="new-password" minLength={8} maxLength={200} {...form.bind('password')} />
      <Submit form={form}>{L('register')}</Submit>
    </form>
  )
}

function Forgot() {
  const { lang } = useLang()
  const L = useL()
  const [sent, setSent] = useState(false)
  const form = useForm({ email: '' })
  return (
    <>
      {sent ? <p role="status" className="ec-ac-text">{L('linkSent')}</p> : (
        <form className="ec-gf-fields" onSubmit={form.run(async f => { await accountCall('POST', '/forgot', { ...f, lang }, L('failed')); setSent(true) })}>
          <p className="ec-ac-text ec-gf-wide">{L('forgotSub')}</p>
          <Field label={L('email')} type="email" dir="ltr" autoComplete="username" maxLength={190} {...form.bind('email')} />
          <Submit form={form}>{L('sendLink')}</Submit>
        </form>
      )}
      <a className="ec-cart-link" href="#login">{L('back')}</a>
    </>
  )
}

function Reset({ token, onDone }) {
  const L = useL()
  const form = useForm({ password: '' })
  return (
    <>
      <form className="ec-gf-fields" onSubmit={form.run(async f => onDone(await accountCall('POST', '/reset', { ...f, token }, L('failed'))))}>
        <Field label={L('newPassword')} help={L('passwordHelp')} type="password" dir="ltr" autoComplete="new-password" minLength={8} maxLength={200} {...form.bind('password')} />
        <Submit form={form}>{L('save')}</Submit>
      </form>
      <a className="ec-cart-link" href="#forgot">{L('forgot')}</a>
    </>
  )
}

const yearOf = iso => receiptDate(iso).slice(-4)

function Dashboard({ data, setData, note }) {
  const { lang } = useLang()
  const L = useL()
  const { donor, donations } = data
  const [year, setYear] = useState('')
  const [resend, setResend] = useState('')
  const years = [...new Set(donations.map(d => yearOf(d.date)))]
  const shown = year ? donations.filter(d => yearOf(d.date) === year) : donations
  const paid = shown.filter(d => d.status === 'paid')

  const logout = async () => {
    try { await accountCall('POST', '/logout', {}, L('failed')) } catch (e) { setResend(e.message); return }
    dropDetails()
    window.location.href = '/account'
  }
  const sendAgain = async () => {
    setResend(L('busy'))
    try { await accountCall('POST', '/verify/send', { lang }, L('failed')); setResend(L('resent')) } catch (e) { setResend(e.message) }
  }

  return (
    <section className="ec-cart-wrap">
      <div className="ec-inner">
        <div className="ec-ac-head">
          <h1 className="ec-cart-title">{L('hello')} {donor.first_name}</h1>
          <button type="button" className="ec-cart-link" onClick={logout}>{L('logout')}</button>
        </div>
        {note && <p className={note.ok ? 'ec-ac-ok' : 'ec-pay-note'} role="status">{note.ok ? L(note.text) : note.message}</p>}
        {!donor.verified && (
          <div className="ec-pay-note ec-ac-verify">
            <div><strong>{L('verifyTitle')}</strong> <bdi dir="ltr">({donor.email})</bdi><br /><span>{L('verifySub')}</span></div>
            <button type="button" className="ec-cart-link" onClick={sendAgain}>{L('resend')}</button>
          </div>
        )}
        {resend && <p role="status" className="ec-ac-text">{resend}</p>}

        <dl className="ec-ac-stats">
          <div><dt>{L('total')}</dt><dd>{fmt(paid.reduce((s, d) => s + d.amount, 0))} <small>QAR</small></dd></div>
          <div><dt>{L('count')}</dt><dd>{paid.length}</dd></div>
          <div><dt>{L('lastOne')}</dt><dd dir="ltr">{paid[0] ? receiptDate(paid[0].date) : '—'}</dd></div>
        </dl>

        <div className="ec-ac-head">
          <h2 className="ec-ac-h2">{L('donations')}</h2>
          {years.length > 1 && (
            <label className="ec-ac-year">{L('year')}
              <select className="ec-field" value={year} onChange={e => setYear(e.target.value)}>
                <option value="">{L('allYears')}</option>
                {years.map(y => <option key={y}>{y}</option>)}
              </select>
            </label>
          )}
        </div>
        {!donations.length ? (
          <div className="ec-dl-empty ec-ac-empty">
            <p><strong>{L('none')}</strong><br />{L('noneSub')}</p>
            <a className="ec-btn-primary" href="/donate">{L('browse')}</a>
          </div>
        ) : <ul className="ec-ac-list">{shown.map(d => <Donation key={d.ref} d={d} />)}</ul>}

        <div className="ec-ac-forms">
          <Details donor={donor} onSaved={setData} />
          <Password />
        </div>
      </div>
    </section>
  )
}

function Donation({ d }) {
  const L = useL()
  const single = d.items.length === 1 ? d.items[0] : null
  return (
    <li className="ec-ac-item">
      <div className="ec-ac-main">
        <div className="ec-ac-meta">
          <span dir="ltr">{receiptDate(d.date)}</span>
          <span className={`ec-ac-badge ec-ac-${d.status}`}>{L(d.status)}</span>
          {d.test && <span className="ec-ac-badge">{L('test')}</span>}
          {d.receipt_no && <span dir="ltr">{d.receipt_no}</span>}
        </div>
        {single ? <h3>{single.name}</h3> : <ul className="ec-ac-lines">{d.items.map((i, n) => <li key={n}><span>{i.name}</span> <b>{fmt(i.amount)} QAR</b></li>)}</ul>}
        {d.gift_to && <p>{L('giftTo')} {d.gift_to}</p>}
      </div>
      <strong className="ec-ac-amount">{fmt(d.amount)} QAR</strong>
      <div className="ec-ac-actions">
        {d.receipt_no && <a className="ec-cart-link" href={`/pay/receipt?ref=${d.ref}`} target="_blank" rel="noopener">{L('receipt')}</a>}
        {d.gift_card && <a className="ec-cart-link" href={`/gift/card?g=${d.gift_card}`}>{L('giftCard')}</a>}
        {d.payment_id && <a className="ec-cart-link" href={`/pay/result?id=${d.payment_id}`}>{L('check')}</a>}
        {d.status === 'paid' && single?.campaign && <a className="ec-cart-link" href={`/donate/${single.campaign}`}>{L('again')}</a>}
      </div>
    </li>
  )
}

function Card({ title, children }) {
  return <details className="ec-dn-card ec-ac-card"><summary>{title}</summary><div className="ec-dn-card-body">{children}</div></details>
}

function Details({ donor, onSaved }) {
  const { lang } = useLang()
  const L = useL()
  const [ok, setOk] = useState(false)
  const { verified, ...rest } = donor
  const form = useForm({ ...rest, password: '' })
  const moved = form.f.email.trim().toLowerCase() !== donor.email
  return (
    <Card title={L('details')}>
      <form className="ec-gf-fields" onSubmit={form.run(async f => { setOk(false); const d = await accountCall('PUT', '', { ...f, lang }, L('failed')); onSaved(d); form.setF({ ...d.donor, password: '' }); setOk(true) })}>
        <Field label={L('first')} wide={false} autoComplete="given-name" maxLength={60} {...form.bind('first_name')} />
        <Field label={L('last')} wide={false} autoComplete="family-name" maxLength={60} {...form.bind('last_name')} />
        <Field label={L('phone')} help={L('phoneHelp')} type="tel" dir="ltr" autoComplete="tel" maxLength={20} {...form.bind('phone')} />
        <Field label={L('email')} type="email" dir="ltr" autoComplete="email" maxLength={190} {...form.bind('email')} />
        {moved && <Field label={L('emailChange')} type="password" dir="ltr" autoComplete="current-password" maxLength={200} {...form.bind('password')} />}
        <Submit form={form}>{L('save')}</Submit>
        {ok && <p role="status" className="ec-ac-text ec-gf-wide">{L('saved')}</p>}
      </form>
    </Card>
  )
}

function Password() {
  const L = useL()
  const [ok, setOk] = useState(false)
  const form = useForm({ current: '', password: '' })
  return (
    <Card title={L('changePassword')}>
      <form className="ec-gf-fields" onSubmit={form.run(async f => { setOk(false); await accountCall('PUT', '/password', f, L('failed')); form.setF({ current: '', password: '' }); setOk(true) })}>
        <Field label={L('currentPassword')} type="password" dir="ltr" autoComplete="current-password" maxLength={200} {...form.bind('current')} />
        <Field label={L('newPassword')} help={L('passwordHelp')} type="password" dir="ltr" autoComplete="new-password" minLength={8} maxLength={200} {...form.bind('password')} />
        <Submit form={form}>{L('changePassword')}</Submit>
        {ok && <p role="status" className="ec-ac-text ec-gf-wide">{L('passwordSaved')}</p>}
      </form>
    </Card>
  )
}
