// The receipt of a paid donation (سند قبض) at /pay/receipt?ref=… Bilingual, one A4 page, printed or saved as PDF from
// the browser. ReceiptEmail (here and on /pay/result) sends it to the donor's e-mail.
import { useState } from 'react'
import { useLang, pick } from './lang.jsx'

const TXT = {
  print: ['اطبع السند أو احفظه PDF', 'Print or save as PDF'],
  home: ['العودة للرئيسية', 'Back to home'],
  mail: ['أرسل سند القبض إلى بريدك', 'Send the receipt to your email'],
  other: ['أرسله إلى بريد آخر', 'Send it to another email'],
  mailed: ['أرسلنا سند القبض إلى بريدك الإلكتروني. إن لم تجده فراجع البريد غير الهام.', 'We sent the receipt to your email. If you cannot find it, check your spam folder.'],
  address: ['البريد الإلكتروني', 'Email'],
  send: ['إرسال', 'Send'],
  sending: ['جارِ الإرسال…', 'Sending…'],
  failed: ['تعذر الإرسال، حاول مرة أخرى.', 'Could not send, please try again.'],
}
const useL = () => { const { lang } = useLang(); return k => TXT[k][lang === 'en' ? 1 : 0] }
const money = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Day/month/year in Qatar, wherever the donor is. */
export const receiptDate = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { timeZone: 'Asia/Qatar', day: '2-digit', month: '2-digit', year: 'numeric' }) }

export function ReceiptEmail({ donation, sent }) {
  const L = useL()
  const [email, setEmail] = useState('')
  const [state, setState] = useState(sent ? 'sent' : 'form')
  const [error, setError] = useState('')
  const submit = async e => {
    e.preventDefault()
    setError('')
    setState('busy')
    try {
      const res = await fetch('/api/pay/receipt/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: donation, email }) })
      const d = await res.json().catch(() => ({}))
      if (res.ok) { setState('sent'); return }
      setError(d.error || L('failed'))
    } catch { setError(L('failed')) }
    setState('form')
  }
  if (state === 'sent') return (
    <div className="ec-rc-mail" role="status">
      <p>{L('mailed')}</p>
      <button type="button" className="ec-rc-link" onClick={() => setState('form')}>{L('other')}</button>
    </div>
  )
  return (
    <form className="ec-rc-mail" onSubmit={submit}>
      <label htmlFor="receipt-email">{L('mail')}</label>
      <div>
        <input id="receipt-email" className="ec-field" type="email" dir="ltr" required maxLength={200} autoComplete="email" placeholder="name@example.com" value={email} onChange={e => setEmail(e.target.value)} />
        <button type="submit" className="ec-btn-outline" disabled={state === 'busy'}>{L(state === 'busy' ? 'sending' : 'send')}</button>
      </div>
      {error && <p role="alert" className="ec-dn-notice">{error}</p>}
    </form>
  )
}

// One line of the receipt: Arabic label, the value, English label.
const Row = ({ ar, en, children }) => <div className="ec-rc-row"><dt>{ar}</dt><dd>{children}</dd><dt lang="en" dir="ltr" aria-hidden="true">{en}</dt></div>

export default function ReceiptPage({ r, logo }) {
  const { settings: s, lang } = useLang()
  const L = useL()
  const mark = r.test ? ['تجريبي', 'TEST'] : r.status === 'refunded' ? ['مُسترد', 'REFUNDED'] : null
  const signer = [pick(r.signer, 'ar'), r.signer?.en].filter((v, i, a) => v && a.indexOf(v) === i)
  const notes = [pick(r.note, 'ar'), r.note?.en].filter((v, i, a) => v && a.indexOf(v) === i)
  return (
    <div className="ec-rc-page">
      <style>{'@page { size: A4; margin: 0 }'}</style>{/* here, not in site.css, so other pages print normally */}
      <div className="ec-rc-bar" dir={lang === 'en' ? 'ltr' : 'rtl'}>
        <button type="button" className="ec-btn-primary" onClick={() => window.print()}>{L('print')}</button>
        <a className="ec-btn-outline" href="/">{L('home')}</a>
      </div>
      <main className="ec-rc" dir="rtl" lang="ar">
        {mark && <div className="ec-rc-mark" aria-hidden="true"><span>{mark[0]}</span><span>{mark[1]}</span></div>}
        <header className="ec-rc-head">
          <img src={logo} alt={pick(s.site_name, 'ar')} />
          <div>
            <h1>سند قبض</h1>
            <p lang="en" dir="ltr">Donation Receipt</p>
          </div>
        </header>
        <div className="ec-rc-meta">
          <div><span>رقم السند <i lang="en">Receipt No.</i></span><strong dir="ltr">{r.no}</strong></div>
          <div><span>التاريخ <i lang="en">Date</i></span><strong dir="ltr">{receiptDate(r.date)}</strong></div>
          <div className="ec-rc-sum"><span>المبلغ <i lang="en">Amount</i></span><strong dir="ltr">QAR {money(r.amount)}</strong></div>
        </div>
        {mark && <p className="ec-rc-flag">{r.test ? 'سند تجريبي: لم يُدفع أي مبلغ حقيقي.' : 'تم رد مبلغ هذا التبرع إلى المتبرع.'} <bdi lang="en">{r.test ? 'Test receipt, no real money was paid.' : 'This donation was refunded.'}</bdi></p>}
        <dl>
          <Row ar="استلمنا من" en="Received from"><strong>{r.name}</strong></Row>
          <Row ar="مبلغًا وقدره" en="The sum of">{r.words.ar}<small lang="en" dir="ltr">{r.words.en}</small></Row>
          <Row ar="طريقة الدفع" en="Payment method">دفع إلكتروني{r.card_type && <> (<bdi>{r.card_type}</bdi>)</>}</Row>
          {r.gift_to && <Row ar="إهداء إلى" en="A gift to">{r.gift_to}</Row>}
          <Row ar="الرقم المرجعي" en="Reference"><bdi dir="ltr">{r.ref}</bdi></Row>
        </dl>
        <table>
          <thead><tr><th scope="col">وذلك عن <i lang="en">Being for</i></th><th scope="col">المبلغ <i lang="en">QAR</i></th></tr></thead>
          <tbody>{r.items.map((i, n) => <tr key={n}><td>{i.name}</td><td dir="ltr">{money(i.amount)}</td></tr>)}</tbody>
          <tfoot><tr><th scope="row">الإجمالي <i lang="en">Total</i></th><td dir="ltr">{money(r.amount)}</td></tr></tfoot>
        </table>
        <div className="ec-rc-end">
          <div>
            <p className="ec-rc-thanks">تقبّل الله منكم وجعله في ميزان حسناتكم.</p>
            {notes.map((n, i) => <p key={i} dir="auto">{n}</p>)}
            {!r.stamp && <p>سند إلكتروني صادر آليًا ولا يحتاج إلى توقيع أو ختم.<br /><bdi lang="en">Issued electronically, valid without signature or stamp.</bdi></p>}
          </div>
          {(r.stamp || signer.length > 0) && (
            <div className="ec-rc-sign">
              {r.stamp && <img src={r.stamp} alt="ختم المؤسسة أو توقيع المسؤول" />}
              {signer.map((n, i) => <p key={i} dir="auto">{n}</p>)}
            </div>
          )}
        </div>
        <footer>
          <strong>{pick(s.site_name, 'ar')}</strong>
          <p>{[pick(s.address, 'ar'), s.phone, s.email].filter(Boolean).map((v, i) => <span key={i}><bdi>{v}</bdi></span>)}</p>
          {pick(s.license, 'ar') && <p>{pick(s.license, 'ar')}</p>}
        </footer>
      </main>
    </div>
  )
}
