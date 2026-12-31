// «حالات تراحم»: people in need whose support is raised one by one, as cards with search and filters.
// CasesSection is the home-page section (the first few cases); CasesPage lists all of them at /cases.
// A case opens its donation page at /donate/<id>, like a campaign.
import { useId, useState } from 'react'
import { useLang, useT } from './lang.jsx'
import { placeholderFor } from './placeholder.jsx'
import { GROUPS } from '../shared/sectionTypes.js'

const TXT = {
  search: ['ابحث برقم الحالة أو التفاصيل...', 'Search by case number or details...'],
  filter: ['تصفية الحالات', 'Filter cases'],
  all: ['الكل', 'All'],
  active: ['حالة نشطة', 'Active'],
  adult: ['بالغين', 'Adults'],
  child: ['أطفال', 'Children'],
  family: ['أسر', 'Families'],
  number: ['رقم الحالة', 'Case number'],
  raised: ['تم جمع', 'Raised'],
  target: ['المطلوب', 'Needed'],
  complete: ['اكتمل المبلغ بفضل الله', 'Fully funded, thank God'],
  details: ['تفاصيل الحالة', 'Case details'],
  support: ['ادعم الحالة', 'Support'],
  aiNote: ['صورة مولّدة بالذكاء الاصطناعي لأغراض توضيحية فقط', 'AI-generated image, for illustration only'],
  viewAll: ['عرض جميع الحالات', 'View all cases'],
  empty: ['لا توجد حالات مطابقة لبحثك.', 'No cases match your search.'],
  none: ['لا توجد حالات حاليًا.', 'There are no cases right now.'],
  reset: ['عرض كل الحالات', 'Show all cases'],
}

const fmt = n => Number(n || 0).toLocaleString('en-US')
const isDone = c => Number(c.target) > 0 && Number(c.raised) >= Number(c.target)
// ٠-٩ typed on an Arabic keyboard also find a case number
const plain = s => String(s ?? '').toLowerCase().replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))

function useTxt() {
  const { lang } = useLang()
  return k => TXT[k][lang === 'en' ? 1 : 0]
}

export function CasesSection({ content: c, items }) {
  const t = useT()
  if (!items.length) return null
  const bg = { white: '#fff', cream: '#FAFAF8', warm: '#F4F2EE' }[c.bg] || '#F4F2EE'
  return (
    <section id={c.anchor || undefined} className="ec-section ec-cs-section" style={{ background: bg }}>
      <div className="ec-inner">
        <CaseList c={c} items={items} limit={Number(c.home_count) || 6} head={
          <div>
            <h2 className="ec-cs-title">{t(c.title)}<span className="ec-cs-pulse" aria-hidden="true" /></h2>
            {t(c.subtitle) && <p className="ec-cs-sub">{t(c.subtitle)}</p>}
          </div>
        } />
      </div>
    </section>
  )
}

// The page's title is in the banner above it (Site.jsx).
export function CasesPage({ section }) {
  const L = useTxt()
  const items = (section.items || []).map(i => ({ ...i.content, _id: i.id }))
  return (
    <section className="ec-section" style={{ background: '#FAFAF8' }}>
      <div className="ec-inner">
        {items.length ? <CaseList c={section.content || {}} items={items} /> : <p className="ec-dl-empty">{L('none')}</p>}
      </div>
    </section>
  )
}

function CaseList({ c, items, limit = 0, head = null }) {
  const L = useTxt()
  const t = useT()
  const titleId = useId()
  const [filter, setFilter] = useState('')
  const [query, setQuery] = useState('')

  // a filter shows only when it separates some cases from the others
  const tests = { active: x => !isDone(x), ...Object.fromEntries(GROUPS.map(([g]) => [g, x => x.group === g])) }
  const filters = Object.keys(tests).filter(k => { const n = items.filter(tests[k]).length; return n > 0 && n < items.length })
  const on = filters.includes(filter) ? filter : ''
  const q = plain(query).trim()
  const found = items.filter(x => (!on || tests[on](x)) &&
    (!q || [x.number, t(x.name), t(x.category), t(x.desc), t(x.details), t(x.location)].some(s => plain(s).includes(q))))
  const shown = limit ? found.slice(0, limit) : found

  return (
    <>
      <div className="ec-cs-top">
        {head || <span />}
        <div className="ec-cs-search">
          <input type="search" placeholder={L('search')} aria-label={L('search')} value={query} onChange={e => setQuery(e.target.value)} />
          <SearchIcon />
        </div>
      </div>

      {filters.length > 0 && (
        <div className="ec-cs-filters" role="group" aria-labelledby={titleId}>
          <span id={titleId}><FilterIcon /> {L('filter')}</span>
          {['', ...filters].map(k => (
            <button key={k} type="button" aria-pressed={on === k} onClick={() => setFilter(k)}>
              {k && <GroupIcon k={k} />}{L(k || 'all')}
            </button>
          ))}
        </div>
      )}

      {shown.length ? (
        <div className="ec-grid-3 ec-cs-grid">{shown.map(x => <CaseCard key={x._id} x={x} cur={c.currency} />)}</div>
      ) : (
        <div className="ec-dl-empty" role="status">
          <p>{L('empty')}</p>
          <button type="button" className="ec-btn-primary" onClick={() => { setFilter(''); setQuery('') }}>{L('reset')}</button>
        </div>
      )}

      {limit > 0 && items.length > limit && (
        <div style={{ textAlign: 'center', marginTop: 36 }}><a className="ec-btn-outline" href="/cases">{L('viewAll')} ({items.length})</a></div>
      )}
    </>
  )
}

function CaseCard({ x, cur }) {
  const { lang } = useLang()
  const t = useT()
  const L = useTxt()
  const name = t(x.name)
  const target = Number(x.target) || 0
  const raised = Number(x.raised) || 0
  const pct = target > 0 ? Math.min(100, Math.round((raised / target) * 100)) : 0
  const money = n => `${fmt(n)} ${!cur || cur === 'QAR' ? (lang === 'en' ? 'QAR' : 'ر.ق') : cur}`
  const href = `/donate/${x._id}`
  const src = x.image || placeholderFor([x.category, x.name, x.desc])
  return (
    <article className="ec-cs-card ec-card-hover">
      <div className="ec-cs-photo ec-img-zoom">
        <img src={src} alt="" loading="lazy" />
        <span className="ec-cs-no"><span className="ec-visually-hidden">{L('number')} </span>{x.number}</span>
        <div className="ec-cs-over">
          {t(x.category) && <span className="ec-cs-tag">{t(x.category)}</span>}
          <h3><a href={href} className="ec-cs-link">{name}</a></h3>
        </div>
        {(x.ai_image || !x.image) && <p className="ec-cs-ai"><InfoIcon /> {L('aiNote')}</p>}
      </div>
      <div className="ec-cs-body">
        <div className="ec-cs-nums">
          <div><span>{L('raised')}</span><strong>{money(raised)}</strong></div>
          <div><span>{L('target')}</span><b>{money(target)}</b></div>
        </div>
        <div className="ec-cs-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${L('raised')}: ${name}`}><i style={{ width: `${pct}%` }} /></div>
        <div className="ec-cs-actions">
          <a href={href} className="ec-cs-btn" aria-label={`${L('details')}: ${name}`}>{L('details')}</a>
          {isDone(x) ? <span className="ec-cs-done">{L('complete')}</span>
            : <a href={`${href}#donate-card`} className="ec-cs-btn ec-cs-btn-main" aria-label={`${L('support')}: ${name}`}><CardIcon /> {L('support')}</a>}
        </div>
      </div>
    </article>
  )
}

const svg = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 20 20', 'aria-hidden': true }
const SearchIcon = () => <svg {...svg} width="20" height="20"><circle cx="9" cy="9" r="5.5" /><path d="M13.2 13.2L17 17" /></svg>
const FilterIcon = () => <svg {...svg} width="18" height="18"><path d="M3 5h7M14 5h3M3 10h3M10 10h7M3 15h7M14 15h3M12 3.5v3M8 8.5v3M12 13.5v3" /></svg>
const InfoIcon = () => <svg {...svg} width="13" height="13"><circle cx="10" cy="10" r="7.5" /><path d="M10 9.5v4M10 6.6v.1" /></svg>
const CardIcon = () => <svg {...svg} width="18" height="18"><rect x="2.5" y="4.5" width="15" height="11" rx="2" /><path d="M2.5 8.5h15M5.5 12.5h3" /></svg>
const GroupIcon = ({ k }) => (
  <svg {...svg} width="17" height="17">
    {k === 'active' ? <path d="M10 16.5S3.5 12.6 3.5 8.3A3.5 3.5 0 0110 6.4a3.5 3.5 0 016.5 1.9c0 4.3-6.5 8.2-6.5 8.2z" />
      : k === 'family' ? <path d="M3 9.5L10 4l7 5.5M5 8.5V16h10V8.5M8.5 16v-4h3v4" />
      : k === 'child' ? <><circle cx="10" cy="10.5" r="6.5" /><path d="M10 4c0-1.2 1.8-1.6 2.2-.4M7.6 9.6v.1M12.4 9.6v.1M7.8 12.8c1.2 1.2 3.2 1.2 4.4 0" /></>
      : <><circle cx="10" cy="6.5" r="3" /><path d="M4 16.5c.6-3.4 3-5 6-5s5.4 1.6 6 5" /></>}
  </svg>
)

// The case's own wording on its donation page (/donate/<id>).
export const CASE_TXT = {
  donations: ['حالات تراحم', 'Tarahum Cases'],
  firstDonor: ['كن أول من يدعم هذه الحالة', 'Be the first to support this case'],
  donorsBefore: ['متبرعًا سبقوك في دعم هذه الحالة', 'donors have supported this case before you'],
  ref: ['رقم الحالة', 'Case number'],
  type: ['نوع الحالة', 'Type of case'],
  target: ['المبلغ المطلوب', 'Amount needed'],
  about: ['عن الحالة', 'About the case'],
  donateTitle: ['ادعم هذه الحالة', 'Support this case'],
  share: ['شارك الحالة', 'Share this case'],
  related: ['حالات أخرى تنتظر دعمك', 'Other cases waiting for your support'],
  view: TXT.details,
}
export const caseAiNote = TXT.aiNote
