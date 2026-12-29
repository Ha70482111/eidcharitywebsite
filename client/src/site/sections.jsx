import { useEffect, useRef, useState } from 'react'
import { useLang, useT, Link, lines, live } from './lang.jsx'
import { Icon, ICONS, Arrow, Pin, Lock, Check, M, MD, G, GT, N, NM } from '../shared/icons.jsx'
import { addToCart } from './cart.js'
import { CartIcon } from './CartPage.jsx'
import { CasesSection } from './Cases.jsx'
import GiftCard from './GiftCard.jsx'
import { CardImage, partnerLogo } from './placeholder.jsx'

const CR = 18
const CS = '0 2px 18px rgba(0,0,0,0.07)'
const CB = '1px solid #EAE7E2'
const BG = { white: '#fff', cream: '#FAFAF8', warm: '#F4F2EE', navy: N, maroon: M }
const isDark = bg => bg === 'navy' || bg === 'maroon'
const H2 = { fontFamily: 'var(--font)', fontSize: 'clamp(28px,3.2vw,44px)', fontWeight: 900, margin: 0 }

const useDir = () => (useLang().lang === 'ar' ? 'rtl' : 'ltr')

function Label({ text, center = false, dark = false }) {
  if (!text) return null
  const color = dark ? G : GT
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: center ? 'center' : 'flex-start', margin: '0 0 14px' }}>
      <span aria-hidden="true" style={{ width: 26, height: 2, background: G, borderRadius: 1, display: 'block', flexShrink: 0 }} />
      <span style={{ fontSize: 13, fontWeight: 700, color, letterSpacing: '0.06em' }}>{text}</span>
    </div>
  )
}

function Shell({ content, defaultBg = 'white', children, style, padding }) {
  const bg = content.bg || defaultBg
  return (
    <section id={content.anchor || undefined} className={padding ? undefined : 'ec-section'}
      style={{ background: BG[bg] || bg, position: 'relative', overflow: 'hidden', ...(padding ? { padding } : {}), ...style }}>
      <div className="ec-inner">{children}</div>
    </section>
  )
}

function Head({ c, center = true, dark = false, action, margin = '0 0 52px' }) {
  const t = useT()
  const titleColor = dark ? '#fff' : N
  const subColor = dark ? 'rgba(255,255,255,0.78)' : '#5A5450'
  if (!t(c.eyebrow) && !t(c.title) && !t(c.subtitle) && !action) return null
  const block = (
    <div>
      <Label text={t(c.eyebrow)} center={center && !action} dark={dark} />
      {t(c.title) && <h2 style={{ ...H2, color: titleColor, margin: center && !action ? '0 0 10px' : 0 }}>{t(c.title)}</h2>}
      {t(c.subtitle) && <p style={{ fontSize: 16.5, lineHeight: 1.8, color: subColor, maxWidth: center && !action ? 560 : 640, margin: center && !action ? '0 auto' : '8px 0 0' }}>{t(c.subtitle)}</p>}
    </div>
  )
  if (action) {
    return <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', margin, flexWrap: 'wrap', gap: 16 }}>{block}{action}</div>
  }
  return <div style={{ textAlign: center ? 'center' : 'start', margin }}>{block}</div>
}

function OutlineButton({ c, k = 'button' }) {
  const t = useT()
  if (!t(c[k]) || !live(c[`${k}_url`])) return null
  return <a className="ec-btn-outline" href={c[`${k}_url`]}>{t(c[k])}</a>
}

// ─── HERO ────────────────────────────────────────────────────────────────────
function Hero({ content: c, items }) {
  const { lang } = useLang()
  const t = useT()
  const dir = useDir()
  const amounts = String(c.amounts || '').split(',').map(s => Number(s.trim())).filter(n => n > 0)
  const [slide, setSlide] = useState(0)
  const [type, setType] = useState('once')
  const [amount, setAmount] = useState(Number(c.default_amount) || amounts[0] || null)
  const [custom, setCustom] = useState('')
  const [cat, setCat] = useState('')
  const [notice, setNotice] = useState('')
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 768)
  const currency = c.currency || 'QAR'
  const slides = items.filter(i => i.image)

  useEffect(() => {
    const fn = () => setMobile(window.innerWidth < 768)
    window.addEventListener('resize', fn)
    return () => window.removeEventListener('resize', fn)
  }, [])

  useEffect(() => {
    if (slides.length < 2) return
    const ms = Math.max(3, Number(c.slide_seconds) || 8) * 1000
    const id = setInterval(() => setSlide(s => (s + 1) % slides.length), ms)
    return () => clearInterval(id)
  }, [slides.length, c.slide_seconds])

  const current = slides[slide % Math.max(1, slides.length)]
  const finalAmount = custom ? Number(custom) : amount
  const categories = lines(t(c.categories))

  const donate = () => {
    if (!finalAmount || finalAmount <= 0) { setNotice(lang === 'ar' ? 'اختر مبلغ التبرع أولًا' : 'Please choose an amount'); return }
    if (!c.donate_action_url) { setNotice(lang === 'ar' ? 'بوابة الدفع غير مفعلة بعد' : 'Online payment is not available yet'); return }
    const url = new URL(c.donate_action_url, window.location.origin)
    url.searchParams.set('amount', String(finalAmount))
    url.searchParams.set('type', type)
    if (cat) url.searchParams.set('category', cat)
    window.location.href = url.toString()
  }

  // The quick donation goes in the cart as a general donation, or under the chosen category.
  const addCart = () => {
    if (!finalAmount || finalAmount <= 0) { setNotice(lang === 'ar' ? 'اختر مبلغ التبرع أولًا' : 'Please choose an amount'); return }
    const name = cat ? { ar: cat, en: cat } : { ar: 'تبرع عام', en: 'General donation' }
    addToCart({ id: cat ? `general:${cat}` : 'general', name, image: '', cur: currency, pay: c.donate_action_url || '', type, amount: finalAmount, step: amounts[0] })
    setNotice('')
  }

  return (
    <section id={c.anchor || undefined} style={{ position: 'relative', minHeight: mobile ? '100svh' : '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: N }}>
      {slides.map((s, i) => (
        <img key={i} src={s.image} alt="" aria-hidden="true"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: s.position || '50% 50%',
            filter: 'brightness(1.12) saturate(1.15)', opacity: i === slide ? 1 : 0, transition: 'opacity 1.6s ease' }} />
      ))}
      <div style={{ position: 'absolute', inset: 0,
        background: `linear-gradient(${lang === 'ar' ? 'to left' : 'to right'}, rgba(6,14,28,0.72) 0%, rgba(6,14,28,0.52) 22%, rgba(6,14,28,0.22) 46%, rgba(6,14,28,0.04) 66%, transparent 100%)` }} />

      {slides.length > 1 && (
        <div style={{ position: 'absolute', bottom: 20, right: 0, left: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, zIndex: 10 }}>
          {t(current?.label) && (
            <div aria-live="polite" style={{ background: 'rgba(6,14,28,0.6)', backdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 20, padding: '4px 16px', fontSize: 13, fontWeight: 700, color: '#fff', letterSpacing: '0.04em' }}>
              {t(current.label)}
            </div>
          )}
          <div style={{ display: 'flex', gap: 2 }}>
            {slides.map((s, i) => (
              <button key={i} className="ec-dot" onClick={() => setSlide(i)} aria-label={t(s.label) || `${i + 1}`} aria-current={i === slide}>
                <span style={{ width: i === slide ? 28 : 8, background: i === slide ? '#fff' : 'rgba(255,255,255,0.55)' }} />
              </button>
            ))}
          </div>
        </div>
      )}

      <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center' }}>
        <div style={{ maxWidth: 1440, margin: '0 auto', padding: mobile ? '56px 20px 110px' : '72px 64px', width: '100%', display: 'flex', justifyContent: 'flex-start' }}>
          <div style={{ width: mobile ? '100%' : undefined, maxWidth: mobile ? '100%' : 570, background: 'rgba(6,14,30,0.58)', backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)',
            borderRadius: 24, border: '1px solid rgba(255,255,255,0.1)', padding: mobile ? '28px 20px 24px' : '36px 36px 32px', boxShadow: '0 8px 48px rgba(0,0,0,0.28)' }}>
            <Label text={t(c.eyebrow)} dark />
            <h1 style={{ fontFamily: 'var(--font)', fontSize: mobile ? 'clamp(38px,10vw,60px)' : 'clamp(44px,5.5vw,78px)', fontWeight: 900, lineHeight: 1.08, color: '#fff', margin: '0 0 14px' }}>
              {t(c.title)}{t(c.title_gold) && <><br /><span style={{ color: G }}>{t(c.title_gold)}</span></>}
            </h1>
            {t(c.subtitle) && <p style={{ fontSize: mobile ? 15.5 : 17, color: 'rgba(255,255,255,0.92)', lineHeight: 1.85, margin: '0 0 26px', maxWidth: 440 }}>{t(c.subtitle)}</p>}

            {(t(c.btn_primary) || t(c.btn_secondary)) && (
              <div style={{ display: 'flex', gap: 14, margin: c.show_donation_card ? '0 0 28px' : 0, flexWrap: 'wrap' }}>
                {t(c.btn_primary) && live(c.btn_primary_url) && <a className="ec-btn-primary" href={c.btn_primary_url} style={{ padding: '14px 38px', fontSize: 16 }}>{t(c.btn_primary)}</a>}
                {t(c.btn_secondary) && live(c.btn_secondary_url) && <a className="ec-btn-ghost" href={c.btn_secondary_url} style={{ fontSize: 15 }}>{t(c.btn_secondary)} <Arrow c="#fff" dir={dir} /></a>}
              </div>
            )}

            {c.show_donation_card && (
              <div style={{ background: '#fff', borderRadius: 20, boxShadow: '0 24px 64px rgba(0,0,0,0.32)', overflow: 'hidden' }}>
                <div style={{ background: N, padding: '12px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <h2 style={{ fontFamily: 'var(--font)', fontWeight: 800, fontSize: 16, color: '#fff', margin: 0 }}>{t(c.donate_title)}</h2>
                  <div className="ec-toggle" role="group" aria-label={t(c.donate_title)}>
                    {['once', 'monthly'].map(tp => (
                      <button key={tp} type="button" aria-pressed={type === tp} onClick={() => setType(tp)}>
                        {type === tp && <Check />}{tp === 'once' ? t(c.once_label) : t(c.monthly_label)}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ padding: '18px 22px 20px' }}>
                  {categories.length > 0 && (
                    <select className="ec-field" value={cat} onChange={e => setCat(e.target.value)} aria-label={t(c.category_placeholder)}
                      style={{ margin: '0 0 12px', cursor: 'pointer', borderColor: cat ? M : undefined }}>
                      <option value="">{t(c.category_placeholder)}</option>
                      {categories.map(o => <option key={o}>{o}</option>)}
                    </select>
                  )}

                  {amounts.length > 0 && (
                    <div role="group" aria-label={lang === 'ar' ? 'مبلغ التبرع' : 'Donation amount'}
                      style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(4, amounts.length)},1fr)`, gap: 8, margin: '0 0 10px' }}>
                      {amounts.map(a => {
                        const on = amount === a && !custom
                        return (
                          <button key={a} type="button" className="ec-amount-btn" aria-pressed={on} onClick={() => { setAmount(a); setCustom(''); setNotice('') }}
                            style={{ padding: '10px 4px', borderRadius: 9, border: `2px solid ${on ? M : '#D6D1CA'}`, background: on ? M : '#fff', color: on ? '#fff' : N, fontWeight: 800, fontSize: 15, cursor: 'pointer' }}>
                            {a.toLocaleString('en-US')}
                          </button>
                        )
                      })}
                    </div>
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 16px' }}>
                    <input className="ec-field" type="number" min="1" inputMode="numeric" placeholder={t(c.other_amount)} aria-label={t(c.other_amount)} value={custom}
                      onChange={e => { setCustom(e.target.value); setAmount(null); setNotice('') }}
                      style={{ flex: 1, textAlign: 'start', borderColor: custom ? M : undefined }} />
                    <span style={{ fontSize: 14, color: '#6A6560', whiteSpace: 'nowrap', flexShrink: 0 }}>{currency}</span>
                  </div>

                  <div className="ec-donate-row">
                    <button type="button" onClick={donate} className="ec-btn-primary" style={{ padding: 14, fontSize: 16, borderRadius: 12, background: `linear-gradient(135deg,${M},${MD})` }}>
                      {t(c.donate_button)} — {finalAmount ? `${Number(finalAmount).toLocaleString('en-US')} ${currency}` : currency}
                    </button>
                    <button type="button" onClick={addCart} className="ec-btn-cart" aria-label={lang === 'ar' ? 'أضف إلى السلة' : 'Add to cart'} title={lang === 'ar' ? 'أضف إلى السلة' : 'Add to cart'}>
                      <CartIcon s={24} />
                    </button>
                  </div>
                  {notice && <p role="status" style={{ textAlign: 'center', fontSize: 13.5, color: M, fontWeight: 700, margin: '10px 0 0' }}>{notice}</p>}
                  {t(c.secure_note) && (
                    <p style={{ textAlign: 'center', fontSize: 12.5, color: '#6A6560', margin: '10px 0 0', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                      <Lock /> {t(c.secure_note)}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

// ─── GATES (ABWAB) ───────────────────────────────────────────────────────────
function Gates({ content: c, items }) {
  const t = useT()
  return (
    <Shell content={c}>
      <Head c={c} />
      <div className="ec-grid-abwab" style={{ margin: '0 0 42px' }}>
        {items.map((it, i) => (
          <Link key={i} as="div" className="ec-gate-btn" href={it.url}>
            <Icon name={it.icon} image={it.icon_image} />
            <span style={{ fontSize: 14, fontWeight: 700, color: N, textAlign: 'center', lineHeight: 1.3 }}>{t(it.name)}</span>
          </Link>
        ))}
      </div>
      <div style={{ textAlign: 'center' }}><OutlineButton c={c} /></div>
    </Shell>
  )
}

// ─── CAMPAIGNS ───────────────────────────────────────────────────────────────
// A campaign without its own link opens its donation details page.
export const campaignHref = it => (it.url && it.url !== '#' && it.url !== '#donate' ? it.url : it._id ? `/donate/${it._id}` : it.url || '#donate')

function Campaigns({ content: c, items }) {
  const t = useT()
  const { lang } = useLang()
  if (c.listing_only) return null // shown on the donations page (/donate) only
  const cur = c.currency || 'QAR'
  const amounts = String(c.amounts || '50, 100, 250, 500').split(',').map(s => Number(s.trim())).filter(n => n > 0)
  const addLabel = lang === 'ar' ? 'أضف إلى السلة' : 'Add to cart'
  const fmt = n => Number(n || 0).toLocaleString('en-US')
  return (
    <Shell content={c} defaultBg="warm">
      <Head c={c} center={false} action={<OutlineButton c={c} />} margin="0 0 48px" />
      <div className="ec-grid-3">
        {items.map((it, i) => {
          const pct = it.target ? Math.min(100, Math.round((Number(it.raised) / Number(it.target)) * 100)) : 0
          return (
            <article key={i} className="ec-card-hover" style={{ background: '#fff', borderRadius: CR, overflow: 'hidden', boxShadow: CS, display: 'flex', flexDirection: 'column' }}>
              <a href={campaignHref(it)} tabIndex={-1} aria-hidden="true" style={{ position: 'relative', height: 218, overflow: 'hidden', display: 'block' }} className="ec-img-zoom">
                <CardImage src={it.image} texts={[it.name, it.category, it.desc]} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                {t(it.location) && (
                  <div style={{ position: 'absolute', top: 12, insetInlineEnd: 12, background: 'rgba(255,255,255,0.95)', borderRadius: 20, padding: '4px 12px', fontSize: 13, fontWeight: 700, color: N, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Pin c={M} s={12} /> {t(it.location)}
                  </div>
                )}
              </a>
              <div style={{ padding: '22px 22px 20px', display: 'flex', flexDirection: 'column', flex: 1 }}>
                <h3 style={{ fontFamily: 'var(--font)', fontSize: 18.5, fontWeight: 800, color: N, margin: '0 0 7px', lineHeight: 1.3 }}><a href={campaignHref(it)} className="ec-title-link">{t(it.name)}</a></h3>
                <p style={{ fontSize: 14.5, color: '#5A5450', lineHeight: 1.75, margin: '0 0 18px' }}>{t(it.desc)}</p>
                {Number(it.target) > 0 && <>
                  <div className="ec-progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t(it.name)} style={{ margin: '0 0 9px' }}>
                    <div className="ec-progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, margin: '0 0 6px', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ color: M, fontWeight: 800 }}>{pct}% {t(c.pct_label)}</strong>
                    <span style={{ color: '#6A6560' }}>{t(c.target_label)}: {fmt(it.target)} {cur}</span>
                  </div>
                  <div style={{ fontSize: 13.5, color: '#6A6560', margin: '0 0 4px' }}>
                    {t(c.raised_label)}: <strong style={{ color: N }}>{fmt(it.raised)} {cur}</strong>
                    {Number(it.beneficiaries) > 0 && <span> · {t(c.beneficiaries_label)}: {fmt(it.beneficiaries)}</span>}
                  </div>
                </>}
                <div style={{ flex: 1 }} />
                {t(it.permit) && <div style={{ fontSize: 12.5, color: '#6A6560', padding: '11px 0', borderTop: '1px solid #F0EDE8', margin: '12px 0 14px' }}>{t(it.permit)}</div>}
                <div className="ec-dl-actions">
                  {t(c.cta) && <a className="ec-btn-primary" href={campaignHref(it)} style={{ padding: 13, fontSize: 15.5 }}>{t(c.cta)}</a>}
                  {it._id && campaignHref(it) === `/donate/${it._id}` && amounts.length > 0 && (
                    <button type="button" className="ec-btn-cart" aria-label={`${addLabel}: ${t(it.name)}`} title={addLabel}
                      onClick={() => addToCart({ id: it._id, name: it.name, image: it.image || '', cur, pay: c.donate_action_url || '', type: 'once', amount: amounts[0], step: amounts[0] })}>
                      <CartIcon s={22} />
                    </button>
                  )}
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </Shell>
  )
}

// ─── CENTERS ─────────────────────────────────────────────────────────────────
function Centers({ content: c, items }) {
  const t = useT()
  return (
    <Shell content={c}>
      <Head c={c} />
      <div className="ec-grid-4" style={{ gap: 18 }}>
        {items.map((it, i) => {
          const shade = /^#[0-9a-f]{6}$/i.test(it.shade || '') ? it.shade : '#08162A'
          return (
            <Link key={i} href={it.url} as="div" className="ec-img-zoom" style={{ borderRadius: CR, overflow: 'hidden', position: 'relative', height: 460, display: 'block' }}>
              <CardImage src={it.image} texts={[it.name, it.desc]} top style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
              <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(to top,${shade}F8 0%,${shade}B0 50%,${shade}18 100%)` }} />
              <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '24px 22px' }}>
                <h3 style={{ color: '#fff', fontFamily: 'var(--font)', fontSize: 20, fontWeight: 900, margin: '0 0 8px' }}>{t(it.name)}</h3>
                <p style={{ color: 'rgba(255,255,255,0.88)', fontSize: 14, lineHeight: 1.7, margin: '0 0 18px' }}>{t(it.desc)}</p>
                {t(c.button) && <span className="ec-btn-ghost" style={{ padding: '8px 20px', fontSize: 13.5 }}>{t(c.button)}</span>}
              </div>
            </Link>
          )
        })}
      </div>
    </Shell>
  )
}

// ─── IMPACT NUMBERS ──────────────────────────────────────────────────────────
function Impact({ content: c, items }) {
  const t = useT()
  return (
    <section id={c.anchor || undefined} className="ec-section" style={{ background: `linear-gradient(155deg,${N} 0%,${NM} 100%)`, position: 'relative', overflow: 'hidden' }}>
      <div aria-hidden="true" style={{ position: 'absolute', top: -120, left: -120, width: 400, height: 400, borderRadius: '50%', border: '1px solid rgba(155,120,45,0.1)', pointerEvents: 'none' }} />
      <div className="ec-inner">
        <Head c={c} dark />
        <div className="ec-grid-4">
          {items.map((s, i) => (
            <div key={i} style={{ textAlign: 'center', padding: '28px 16px', borderInlineEnd: i < items.length - 1 ? '1px solid rgba(255,255,255,0.1)' : 'none' }}>
              <div dir="ltr" style={{ fontFamily: 'var(--font)', fontSize: 'clamp(52px,6vw,76px)', fontWeight: 900, color: G, lineHeight: 1 }}>{s.num}</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: '#fff', margin: '4px 0 0' }}>{t(s.unit)}</div>
              <div style={{ fontSize: 15.5, fontWeight: 700, color: 'rgba(255,255,255,0.9)', margin: '10px 0 0' }}>{t(s.label)}</div>
              <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.68)', margin: '4px 0 0' }}>{t(s.note)}</div>
            </div>
          ))}
        </div>
        {t(c.note) && <p style={{ textAlign: 'center', fontSize: 13, color: 'rgba(255,255,255,0.62)', margin: '34px 0 0' }}>{t(c.note)}</p>}
      </div>
    </section>
  )
}

// ─── STORY ───────────────────────────────────────────────────────────────────
function Story({ content: c }) {
  const t = useT()
  const dir = useDir()
  return (
    <Shell content={c} defaultBg="cream">
      <div className="ec-grid-story">
        <div className="ec-img-zoom" style={{ borderRadius: CR + 4, overflow: 'hidden', height: 480, position: 'relative', background: '#EAE7E2' }}>
          <CardImage src={c.image} texts={[c.title, c.quote]} fallback="home" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center top' }} />
          {(t(c.badge) || t(c.location)) && (
            <div style={{ position: 'absolute', bottom: 20, insetInlineEnd: 20, background: 'rgba(255,255,255,0.97)', borderRadius: 12, padding: '12px 18px', boxShadow: '0 6px 22px rgba(0,0,0,0.1)' }}>
              <div style={{ fontSize: 12.5, color: GT, fontWeight: 700, letterSpacing: '0.05em' }}>{t(c.badge)}</div>
              <div style={{ fontSize: 14.5, fontWeight: 800, color: N, margin: '3px 0 0' }}>{t(c.location)}</div>
            </div>
          )}
        </div>
        <div>
          {t(c.badge) && <div style={{ display: 'inline-block', background: '#FDF0F4', color: M, fontSize: 13, fontWeight: 700, padding: '5px 14px', borderRadius: 20, margin: '0 0 20px', letterSpacing: '0.04em' }}>{t(c.badge)}</div>}
          <h2 style={{ fontFamily: 'var(--font)', fontSize: 'clamp(26px,2.8vw,42px)', fontWeight: 900, color: N, lineHeight: 1.25, margin: '0 0 18px' }}>
            {lines(t(c.title)).map((l, i, a) => <span key={i}>{l}{i < a.length - 1 && <br />}</span>)}
          </h2>
          <div aria-hidden="true" style={{ width: 48, height: 3, background: G, borderRadius: 2, margin: '0 0 24px' }} />
          {t(c.quote) && <blockquote style={{ fontSize: 17, color: '#4A4540', lineHeight: 2, margin: '0 0 14px', borderInlineStart: `3px solid ${M}33`, paddingInlineStart: 18 }}>{t(c.quote)}</blockquote>}
          {t(c.attribution) && <p style={{ fontSize: 14, color: '#6A6560', margin: '0 0 34px', fontStyle: 'italic' }}>{t(c.attribution)}</p>}
          {t(c.button) && live(c.button_url) && (
            <a href={c.button_url} style={{ display: 'inline-flex', alignItems: 'center', gap: 12, color: M, fontWeight: 800, fontSize: 16 }}>
              {t(c.button)}
              <span style={{ width: 44, height: 44, borderRadius: '50%', background: '#FDF0F4', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Arrow c={M} dir={dir} /></span>
            </a>
          )}
        </div>
      </div>
    </Shell>
  )
}

// ─── PROJECTS ────────────────────────────────────────────────────────────────
function Projects({ content: c, items }) {
  const t = useT()
  const dir = useDir()
  const [tab, setTab] = useState('tab1')
  const tabs = [['tab1', t(c.tab1)], ['tab2', t(c.tab2)]].filter(([k, l]) => l && items.some(i => (i.tab || 'tab1') === k))
  const active = tabs.some(([k]) => k === tab) ? tab : tabs[0]?.[0] || 'tab1'
  const cur = items.filter(i => (i.tab || 'tab1') === active)
  return (
    <Shell content={c}>
      <Head c={c} center={false} margin="0 0 40px" action={tabs.length > 1 ? (
        <div role="tablist" style={{ display: 'flex', border: CB, borderRadius: 50, overflow: 'hidden', background: '#fff' }}>
          {tabs.map(([key, label]) => (
            <button key={key} role="tab" aria-selected={active === key} onClick={() => setTab(key)}
              style={{ padding: '11px 30px', minHeight: 44, fontWeight: 700, fontSize: 14.5, background: active === key ? M : 'transparent', color: active === key ? '#fff' : '#5A5450', border: 'none', cursor: 'pointer', transition: 'all 0.2s' }}>
              {label}
            </button>
          ))}
        </div>
      ) : <span />} />
      <div className="ec-grid-3" role={tabs.length > 1 ? 'tabpanel' : undefined}>
        {cur.map((p, i) => (
          <article key={i} className="ec-card-hover" style={{ borderRadius: CR, overflow: 'hidden', border: CB, background: '#fff' }}>
            <div style={{ height: 196, overflow: 'hidden', position: 'relative' }} className="ec-img-zoom">
              <CardImage src={p.image} alt={t(p.type)} texts={[p.type, p.desc]} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
            <div style={{ padding: '18px 20px 22px' }}>
              <div style={{ display: 'flex', gap: 8, margin: '0 0 10px', flexWrap: 'wrap' }}>
                {t(p.type) && <span style={{ background: '#FDF0F4', color: M, fontSize: 13, fontWeight: 700, padding: '3px 11px', borderRadius: 20 }}>{t(p.type)}</span>}
                {t(p.location) && <span style={{ background: '#F4F2EE', color: '#5A5450', fontSize: 13, fontWeight: 600, padding: '3px 11px', borderRadius: 20, display: 'flex', alignItems: 'center', gap: 4 }}><Pin c="#5A5450" s={12} /> {t(p.location)}</span>}
              </div>
              <p style={{ fontSize: 14.5, color: '#5A5450', lineHeight: 1.75, margin: '0 0 14px' }}>{t(p.desc)}</p>
              {t(c.view_label) && live(p.url) && <a href={p.url} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: M, fontWeight: 700, fontSize: 14.5, minHeight: 32 }}>{t(c.view_label)} <Arrow c={M} s={14} dir={dir} /></a>}
            </div>
          </article>
        ))}
      </div>
    </Shell>
  )
}

// ─── GOVERNANCE ──────────────────────────────────────────────────────────────
function Governance({ content: c, items }) {
  const t = useT()
  const dir = useDir()
  return (
    <section id={c.anchor || undefined} className="ec-section" style={{ background: N, position: 'relative', overflow: 'hidden' }}>
      <div aria-hidden="true" style={{ position: 'absolute', top: 0, right: 0, width: 340, height: 340, background: 'rgba(155,120,45,0.05)', borderRadius: '0 0 0 100%', pointerEvents: 'none' }} />
      <div className="ec-inner">
        <Head c={c} dark />
        <div className="ec-grid-4" style={{ margin: '0 0 44px', border: '1px solid rgba(255,255,255,0.1)', borderRadius: CR, overflow: 'hidden' }}>
          {items.map((it, i) => (
            <Link key={i} as="div" href={it.url} className="ec-gov-card" style={{ padding: '36px 28px', borderInlineEnd: i < items.length - 1 ? '1px solid rgba(255,255,255,0.1)' : 'none' }}>
              <div style={{ margin: '0 0 18px' }}><Icon name={it.icon || 'doc'} image={it.icon_image} /></div>
              <h3 style={{ fontFamily: 'var(--font)', fontSize: 19, fontWeight: 800, color: '#fff', margin: '0 0 10px' }}>{t(it.title)}</h3>
              <p style={{ fontSize: 14.5, color: 'rgba(255,255,255,0.72)', lineHeight: 1.8, margin: '0 0 22px' }}>{t(it.desc)}</p>
              {t(c.view_label) && live(it.url) && <div style={{ display: 'flex', alignItems: 'center', gap: 7, color: G, fontSize: 14.5, fontWeight: 700 }}>{t(c.view_label)} <Arrow c={G} s={14} dir={dir} /></div>}
            </Link>
          ))}
        </div>
        {t(c.button) && live(c.button_url) && <div style={{ textAlign: 'center' }}><a className="ec-btn-gold" href={c.button_url}>{t(c.button)}</a></div>}
      </div>
    </section>
  )
}

// ─── JOIN ────────────────────────────────────────────────────────────────────
function Join({ content: c, items }) {
  const t = useT()
  const BGS = { [M]: '#FAF4F6', [NM]: '#F2F4FA', [GT]: '#FAF7EF' }
  return (
    <Shell content={c} defaultBg="warm">
      <Head c={c} margin="0 0 48px" />
      <div className="ec-grid-3">
        {items.map((it, i) => {
          const accent = /^#[0-9a-f]{6}$/i.test(it.accent || '') ? it.accent : M
          const IconC = ICONS[it.icon] || ICONS.heart
          return (
            <div key={i} className="ec-card-hover" style={{ background: BGS[accent.toUpperCase()] || '#fff', borderRadius: CR, padding: '40px 34px', border: `1px solid ${accent}22` }}>
              <div style={{ margin: '0 0 20px' }}><IconC c={accent} /></div>
              <h3 style={{ fontFamily: 'var(--font)', fontSize: 26, fontWeight: 900, color: N, margin: '0 0 10px' }}>{t(it.title)}</h3>
              <p style={{ fontSize: 15, color: '#4A4540', lineHeight: 1.85, margin: '0 0 28px' }}>{t(it.desc)}</p>
              {t(it.cta) && live(it.url) && <a href={it.url} className="ec-hover-fade" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, background: accent, color: '#fff', padding: '10px 28px', borderRadius: 50, fontWeight: 700, fontSize: 14.5 }}>{t(it.cta)}</a>}
            </div>
          )
        })}
      </div>
    </Shell>
  )
}

// ─── MEDIA / NEWS ────────────────────────────────────────────────────────────
// A news item opens its own details page (/news/<id>) unless a link was set for it in the admin.
export const newsHref = it => (live(it.url) ? it.url : it._id ? `/news/${it._id}` : '')

function Media({ content: c, items }) {
  const t = useT()
  if (!items.length) return null
  const [first, ...rest] = items
  return (
    <Shell content={c}>
      <Head c={c} center={false} margin="0 0 40px" action={<OutlineButton c={c} />} />
      <div className={rest.length ? 'ec-grid-2asym' : undefined}>
        <Link as="div" href={newsHref(first)} className="ec-card-hover ec-img-zoom" style={{ borderRadius: CR, overflow: 'hidden', border: CB, display: 'block', background: '#fff' }}>
          <div style={{ height: 300, overflow: 'hidden', position: 'relative' }}><CardImage src={first.image} texts={[first.title, first.desc]} fallback="news" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></div>
          <div style={{ padding: '22px 24px 26px' }}>
            <div style={{ fontSize: 13, color: GT, fontWeight: 700, margin: '0 0 10px' }}>{t(first.date)}</div>
            <h3 style={{ fontFamily: 'var(--font)', fontSize: 20, fontWeight: 800, color: N, margin: '0 0 10px', lineHeight: 1.4 }}>{t(first.title)}</h3>
            <p style={{ fontSize: 14.5, color: '#5A5450', lineHeight: 1.75, margin: 0 }}>{t(first.desc)}</p>
          </div>
        </Link>
        {rest.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {rest.map((n, i) => (
              <Link key={i} as="div" href={newsHref(n)} className="ec-card-hover" style={{ display: 'flex', borderRadius: CR - 4, overflow: 'hidden', border: CB, background: '#fff' }}>
                <div style={{ width: 120, flexShrink: 0, overflow: 'hidden', position: 'relative' }} className="ec-img-zoom">
                  <CardImage src={n.image} texts={[n.title, n.desc]} fallback="news" style={{ width: '100%', height: '100%', minHeight: 124, objectFit: 'cover' }} />
                </div>
                <div style={{ padding: '14px 16px' }}>
                  <div style={{ fontSize: 12.5, color: GT, fontWeight: 700, margin: '0 0 6px' }}>{t(n.date)}</div>
                  <h3 style={{ fontFamily: 'var(--font)', fontSize: 15, fontWeight: 800, color: N, margin: '0 0 6px', lineHeight: 1.4 }}>{t(n.title)}</h3>
                  <p style={{ fontSize: 13.5, color: '#5A5450', lineHeight: 1.65, margin: 0 }}>{t(n.desc)}</p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </Shell>
  )
}

// ─── PARTNERS ────────────────────────────────────────────────────────────────
function Partners({ content: c, items }) {
  const t = useT()
  return (
    <Shell content={c} defaultBg="warm" padding="64px 0">
      <div style={{ textAlign: 'center', margin: '0 0 38px' }}>
        <Label text={t(c.eyebrow)} center />
        {t(c.title) && <h2 style={{ fontFamily: 'var(--font)', fontSize: 30, fontWeight: 900, color: N, margin: 0 }}>{t(c.title)}</h2>}
      </div>
      <ul style={{ display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'center', alignItems: 'center', listStyle: 'none', padding: 0, margin: 0 }}>
        {items.map((p, i) => {
          const logo = p.logo || partnerLogo(p.name)
          return <li key={i}>
            <Link href={p.url} as="div" className="ec-partner-logo" aria-label={t(p.name)}>
              {logo ? <img src={logo} alt={t(p.name)} loading="lazy" />
                : <>
                  <div aria-hidden="true" style={{ width: 56, height: 28, background: '#D6D1CA', borderRadius: 6 }} />
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#5A5450', textAlign: 'center', padding: '0 8px' }}>{t(p.name)}</span>
                </>}
            </Link>
          </li>
        })}
      </ul>
    </Shell>
  )
}

// ─── GENERIC CARDS ───────────────────────────────────────────────────────────
function Cards({ content: c, items }) {
  const t = useT()
  const { lang } = useLang()
  const dir = useDir()
  const cls = { 2: 'ec-grid-2', 3: 'ec-grid-3', 4: 'ec-grid-4g' }[c.columns] || 'ec-grid-3'
  return (
    <Shell content={c}>
      <Head c={c} />
      <div className={cls} style={{ margin: t(c.button) ? '0 0 42px' : 0 }}>
        {items.map((it, i) => {
          // With «open_details» on (the news page) the whole card opens the item's details page.
          const href = c.open_details ? newsHref(it) : ''
          const label = t(it.link_label) || (lang === 'en' ? 'Read more' : 'اقرأ الخبر')
          return (
            <article key={i} className="ec-card-hover" style={{ borderRadius: CR, overflow: 'hidden', border: CB, background: '#fff', position: 'relative' }}>
              <div style={{ height: 200, overflow: 'hidden', position: 'relative' }} className="ec-img-zoom"><CardImage src={it.image} texts={[it.title, c.title, it.desc]} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></div>
              <div style={{ padding: '20px 22px 24px' }}>
                {t(it.date) && <div style={{ fontSize: 13, color: GT, fontWeight: 700, margin: '0 0 8px' }}>{t(it.date)}</div>}
                <h3 style={{ fontFamily: 'var(--font)', fontSize: 19, fontWeight: 800, color: N, margin: '0 0 8px' }}>
                  {href ? <a href={href} className="ec-title-link ec-card-cover">{t(it.title)}</a> : t(it.title)}
                </h3>
                <p style={{ fontSize: 14.5, color: '#5A5450', lineHeight: 1.75, margin: '0 0 12px', whiteSpace: 'pre-line' }}>{t(it.desc)}</p>
                {href ? <span aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: M, fontWeight: 700, fontSize: 14.5, minHeight: 32 }}>{label} <Arrow c={M} s={14} dir={dir} /></span>
                  : t(it.link_label) && live(it.url) && <a href={it.url} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: M, fontWeight: 700, fontSize: 14.5, minHeight: 32 }}>{t(it.link_label)} <Arrow c={M} s={14} dir={dir} /></a>}
              </div>
            </article>
          )
        })}
      </div>
      <div style={{ textAlign: 'center' }}><OutlineButton c={c} /></div>
    </Shell>
  )
}

// ─── TEXT + IMAGE ────────────────────────────────────────────────────────────
function TextBlock({ content: c }) {
  const t = useT()
  const dark = isDark(c.bg)
  const text = (
    <div>
      <Label text={t(c.eyebrow)} dark={dark} />
      {t(c.title) && <h2 style={{ ...H2, color: dark ? '#fff' : N, margin: '0 0 16px' }}>{t(c.title)}</h2>}
      {t(c.body) && <div style={{ fontSize: 17, lineHeight: 2, color: dark ? 'rgba(255,255,255,0.85)' : '#4A4540', whiteSpace: 'pre-line', margin: '0 0 26px' }}>{t(c.body)}</div>}
      {t(c.button) && live(c.button_url) && <a className={dark ? 'ec-btn-gold' : 'ec-btn-primary'} href={c.button_url}>{t(c.button)}</a>}
    </div>
  )
  if (!c.image) return <Shell content={c}><div style={{ maxWidth: 820 }}>{text}</div></Shell>
  const img = <div style={{ borderRadius: CR + 4, overflow: 'hidden', height: 420 }}><img src={c.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></div>
  return <Shell content={c}><div className="ec-grid-story">{c.image_side === 'start' ? <>{img}{text}</> : <>{text}{img}</>}</div></Shell>
}

// ─── DOCUMENTS (PDF downloads) ───────────────────────────────────────────────
function Documents({ content: c, items }) {
  const t = useT()
  return (
    <Shell content={c}>
      <Head c={c} />
      <ul className="ec-docs">
        {items.map((it, i) => (
          <li key={i} className="ec-doc">
            <span className="ec-doc-icon" aria-hidden="true"><Icon name="doc" c={M} /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h3 style={{ fontFamily: 'var(--font)', fontSize: 17, fontWeight: 800, color: N, margin: 0, lineHeight: 1.5 }}>{t(it.title)}</h3>
              {t(it.desc) && <p style={{ fontSize: 14, color: '#5A5450', lineHeight: 1.7, margin: '4px 0 0', whiteSpace: 'pre-line' }}>{t(it.desc)}</p>}
            </div>
            {it.file && <a className="ec-btn-outline" href={it.file} target="_blank" rel="noopener noreferrer" style={{ flexShrink: 0 }}>{t(c.link_label) || t({ ar: 'تحميل', en: 'Download' })}</a>}
          </li>
        ))}
      </ul>
    </Shell>
  )
}

// ─── SUB-PAGE BANNER (title + breadcrumb, shown at the top of every sub-page) ─
export function PageBanner({ page }) {
  const { lang } = useLang()
  const t = useT()
  const title = (lang === 'en' ? page.title_en : page.title_ar) || page.title_ar || page.title_en
  const c = page.content || {}
  return (
    <section style={{ position: 'relative', overflow: 'hidden', background: N, padding: 'clamp(48px, 7vw, 88px) 0' }}>
      {c.image && <>
        <img src={c.image} alt="" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        <div style={{ position: 'absolute', inset: 0, background: `${N}D9` }} />
      </>}
      <div className="ec-inner" style={{ position: 'relative' }}>
        <nav aria-label={lang === 'ar' ? 'مسار التنقل' : 'Breadcrumb'} style={{ fontSize: 14, color: 'rgba(255,255,255,0.75)', margin: '0 0 14px' }}>
          <a href="/" className="ec-crumb">{lang === 'ar' ? 'الرئيسية' : 'Home'}</a>
          <span aria-hidden="true" style={{ margin: '0 8px', color: G }}>/</span>
          <span aria-current="page">{title}</span>
        </nav>
        <h1 style={{ ...H2, color: '#fff', fontSize: 'clamp(30px,3.6vw,50px)' }}>{title}</h1>
        {t(c.subtitle) && <p style={{ fontSize: 17, lineHeight: 1.8, color: 'rgba(255,255,255,0.85)', maxWidth: 720, margin: '12px 0 0' }}>{t(c.subtitle)}</p>}
      </div>
    </section>
  )
}

// ─── CTA BANNER ──────────────────────────────────────────────────────────────
function CtaBanner({ content: c }) {
  const t = useT()
  const base = c.bg === 'navy' ? N : M
  return (
    <section id={c.anchor || undefined} style={{ position: 'relative', overflow: 'hidden', background: base, padding: '72px 0' }}>
      {c.image && <>
        <img src={c.image} alt="" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        <div style={{ position: 'absolute', inset: 0, background: `${base}D9` }} />
      </>}
      <div className="ec-inner" style={{ position: 'relative', textAlign: 'center' }}>
        {t(c.title) && <h2 style={{ ...H2, color: '#fff', margin: '0 0 12px' }}>{t(c.title)}</h2>}
        {t(c.subtitle) && <p style={{ fontSize: 17, color: 'rgba(255,255,255,0.88)', maxWidth: 620, margin: '0 auto 28px', lineHeight: 1.8 }}>{t(c.subtitle)}</p>}
        {t(c.button) && live(c.button_url) && <a href={c.button_url} className="ec-hover-fade" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 48, background: '#fff', color: base, padding: '12px 40px', borderRadius: 50, fontWeight: 800, fontSize: 16 }}>{t(c.button)}</a>}
      </div>
    </section>
  )
}

// ─── GIFT («أغلى هدية») ──────────────────────────────────────────────────────
// Home-page entry to the gift page (/gift): the occasions open the page with that occasion picked.
function Gift({ content: c, items }) {
  const { lang } = useLang()
  const t = useT()
  const href = c.button_url || '/gift'
  const sample = items[0] || {}
  return (
    <Shell content={c} defaultBg="cream">
      <div className="ec-gift-home">
        <div>
          <Label text={t(c.eyebrow)} />
          {t(c.title) && <h2 style={{ ...H2, color: N, margin: '0 0 12px' }}>{t(c.title)}</h2>}
          {t(c.subtitle) && <p style={{ fontSize: 16.5, lineHeight: 1.9, color: '#5A5450', margin: '0 0 24px', maxWidth: 560 }}>{t(c.subtitle)}</p>}
          {items.length > 0 && (
            <ul className="ec-gift-occasions">
              {items.map(o => (
                <li key={o._id}><a href={`${href}${href.includes('?') ? '&' : '?'}occasion=${o._id}`}><Icon name={o.icon || 'gift'} /><span>{t(o.name)}</span></a></li>
              ))}
            </ul>
          )}
          {t(c.button) && <a className="ec-btn-primary" href={href} style={{ padding: '14px 40px', fontSize: 16 }}>{t(c.button)}</a>}
        </div>
        <div className="ec-gift-visual" aria-hidden="true">
          {c.image ? <img src={c.image} alt="" loading="lazy" className="ec-gift-photo" /> : <>
            <GiftCard lang={lang} className="ec-gift-back" gift={{ design: 'ivory', occasion: t(sample.name), icon: sample.icon, to: '', from: '' }} />
            <GiftCard lang={lang} className="ec-gift-front" gift={{ design: 'maroon', occasion: t(sample.name), icon: sample.icon,
              to: lang === 'en' ? 'Someone you love' : 'من تحب', from: lang === 'en' ? 'You' : 'أنت', message: t(sample.message) }} />
          </>}
        </div>
      </div>
    </Shell>
  )
}

// ─── FORM (volunteer, partnership…) ──────────────────────────────────────────
// Each item is one field. Entries are sent to /api/forms/<section id> and listed in /admin → الطلبات الواردة.
const FORM_AUTOCOMPLETE = { email: 'email', tel: 'tel' }

function Form({ section, content: c, items }) {
  const { lang } = useLang()
  const t = useT()
  const [values, setValues] = useState({})
  const [trap, setTrap] = useState('')
  const [state, setState] = useState('idle') // idle | sending | sent
  const [error, setError] = useState('')
  const card = useRef(null)
  const L = (ar, en) => (lang === 'ar' ? ar : en)
  const set = (id, v) => { setValues(x => ({ ...x, [id]: v })); setError('') }
  const points = lines(t(c.side_points))
  const hasSide = t(c.side_title) || points.length > 0 || c.image

  const submit = async e => {
    e.preventDefault()
    const missing = items.find(it => it.required && it.kind === 'checkboxes' && !(values[it._id] || []).length)
    if (missing) return setError(L(`اختر من «${t(missing.label)}»`, `Please choose from “${t(missing.label)}”`))
    setState('sending')
    try {
      const res = await fetch(`/api/forms/${section.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: values, website: trap, lang }) })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(lang === 'ar' && data?.error ? data.error : L('تعذر إرسال الطلب، حاول مرة أخرى.', 'Could not send your request. Please try again.'))
      setState('sent')
      setValues({})
      card.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? L('تعذر الاتصال، تأكد من الإنترنت وحاول مرة أخرى.', 'Connection failed. Check your internet and try again.') : err.message)
      setState('idle')
    }
  }

  const input = it => {
    const id = `ec-f${section.id}-${it._id}`
    const v = values[it._id] ?? (it.kind === 'checkboxes' ? [] : '')
    const label = <>{t(it.label)}{it.required && <span aria-hidden="true" style={{ color: M }}> *</span>}</>
    const cls = `ec-form-field${it.wide || it.kind === 'textarea' || it.kind === 'checkboxes' ? ' ec-form-wide' : ''}`
    const opts = lines(t(it.options))
    if (it.kind === 'checkboxes') {
      return (
        <fieldset key={it._id} className={cls}>
          <legend>{label}</legend>
          <div className="ec-form-chips">
            {opts.map(o => (
              <label key={o} className="ec-form-chip">
                <input type="checkbox" checked={v.includes(o)} onChange={e => set(it._id, e.target.checked ? [...v, o] : v.filter(x => x !== o))} />
                <span><Check />{o}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )
    }
    const common = { id, className: 'ec-field', required: !!it.required, value: v, placeholder: t(it.placeholder) || undefined, onChange: e => set(it._id, e.target.value) }
    let control
    if (it.kind === 'textarea') control = <textarea {...common} rows={4} maxLength={3000} />
    else if (it.kind === 'select') control = (
      <select {...common}>
        <option value="">{L('اختر…', 'Choose…')}</option>
        {opts.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    )
    else control = <input {...common} type={it.kind || 'text'} maxLength={200} autoComplete={FORM_AUTOCOMPLETE[it.kind]}
      dir={['email', 'tel', 'number', 'date'].includes(it.kind) ? 'ltr' : undefined} inputMode={it.kind === 'tel' ? 'tel' : undefined} />
    return <div key={it._id} className={cls}><label htmlFor={id}>{label}</label>{control}</div>
  }

  return (
    <Shell content={c} defaultBg="cream">
      <Head c={c} margin="0 0 44px" />
      <div className={hasSide ? 'ec-form-layout' : undefined} style={hasSide ? undefined : { maxWidth: 820, margin: '0 auto' }}>
        {hasSide && (
          <aside className="ec-form-side">
            {c.image && <img src={c.image} alt="" style={{ width: '100%', height: 200, objectFit: 'cover', borderRadius: 14, margin: '0 0 24px', display: 'block' }} />}
            {t(c.side_title) && <h3 style={{ fontFamily: 'var(--font)', fontSize: 23, fontWeight: 900, color: '#fff', margin: '0 0 20px' }}>{t(c.side_title)}</h3>}
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 14 }}>
              {points.map(p => (
                <li key={p} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', fontSize: 15.5, lineHeight: 1.7, color: 'rgba(255,255,255,0.92)' }}>
                  <span aria-hidden="true" className="ec-form-tick"><Check /></span>{p}
                </li>
              ))}
            </ul>
          </aside>
        )}
        <div className="ec-form-card" ref={card}>
          {state === 'sent' ? (
            <div role="status" style={{ textAlign: 'center', padding: '40px 8px' }}>
              <span aria-hidden="true" className="ec-form-done"><Check /></span>
              <p style={{ fontSize: 18, fontWeight: 700, color: N, lineHeight: 1.8, margin: '18px auto 24px', maxWidth: 460, whiteSpace: 'pre-line' }}>
                {t(c.success) || L('شكرًا لك! وصلنا طلبك.', 'Thank you! We received your request.')}
              </p>
              <button type="button" className="ec-btn-outline" onClick={() => setState('idle')}>{L('إرسال طلب آخر', 'Send another request')}</button>
            </div>
          ) : (
            <form onSubmit={submit}>
              <div className="ec-form-grid">{items.map(input)}</div>
              <div aria-hidden="true" style={{ position: 'absolute', insetInlineStart: -10000, width: 1, height: 1, overflow: 'hidden' }}>
                <label>Website<input tabIndex={-1} autoComplete="off" value={trap} onChange={e => setTrap(e.target.value)} /></label>
              </div>
              {error && <p role="alert" style={{ color: M, fontWeight: 700, fontSize: 14.5, margin: '18px 0 0' }}>{error}</p>}
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', margin: '24px 0 0' }}>
                <button className="ec-btn-primary" disabled={state === 'sending'}>{state === 'sending' ? L('جارِ الإرسال…', 'Sending…') : t(c.submit) || L('إرسال', 'Send')}</button>
                {t(c.privacy) && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#6B6560' }}><Lock />{t(c.privacy)}</span>}
              </div>
            </form>
          )}
        </div>
      </div>
    </Shell>
  )
}

export const SECTION_COMPONENTS = {
  hero: Hero, gates: Gates, campaigns: Campaigns, cases: CasesSection, centers: Centers, impact: Impact, story: Story,
  projects: Projects, governance: Governance, join: Join, media: Media, partners: Partners,
  cards: Cards, text_block: TextBlock, cta_banner: CtaBanner, documents: Documents, gift: Gift, form: Form,
}
