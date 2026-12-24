import { useEffect, useState } from 'react'
import { get } from './api.js'
import { useToast } from './ui.jsx'
import { placeholderFor } from '../site/placeholder.jsx'
import { num, money, percent, qatarTime, query } from './donationTools.js'
import { downloadXlsx } from './xlsx.js'

const STATES = { active: ['ظاهر', '#1F7A4D'], hidden: ['مخفي', '#6A6560'], deleted: ['محذوف من الموقع', '#A32020'] }
const SORTS = {
  site: ['ترتيب الموقع', null], online: ['الأعلى تحصيلًا في الفترة', (a, b) => b.online - a.online],
  progress: ['الأقرب للهدف', (a, b) => (b.target ? b.raised / b.target : 0) - (a.target ? a.raised / a.target : 0)],
}

export default function DonationProjects({ range, test, reload, onPayments }) {
  const toast = useToast()
  const [list, setList] = useState(null)
  const [text, setText] = useState('')
  const [state, setState] = useState('')
  const [sort, setSort] = useState('site')
  const qs = query({ ...range, test: test && 1 })
  useEffect(() => {
    let live = true
    get(`/api/admin/donations/projects?${qs}`).then(d => { if (live) setList(d.projects) }).catch(e => { if (live) toast(e.message, 'error') })
    return () => { live = false }
  }, [qs, reload])
  if (!list) return <p>جارِ التحميل…</p>

  const rows = list.filter(p => (!state || p.state === state) && `${p.name} ${p.category}`.includes(text.trim()))
  if (SORTS[sort][1]) rows.sort(SORTS[sort][1])
  const total = k => rows.reduce((n, p) => n + p[k], 0)
  const exportXlsx = () => downloadXlsx('تقرير المشاريع', [
    ['المشروع', 'التصنيف', 'الحالة', 'المستهدف (ر.ق)', 'المجموع المكتوب في الموقع (ر.ق)', 'نسبة الإنجاز', 'المدفوع أونلاين في الفترة (ر.ق)', 'عدد التبرعات', 'آخر تبرع'],
    ...rows.map(p => [p.name, p.category, STATES[p.state]?.[0], p.target, p.raised, p.target ? percent(p.raised, p.target) : '', p.online, p.count, qatarTime(p.last_at)]),
  ], { money: [3, 4, 6] })
  return (
    <>
      <div className="ad-card dr-filters">
        <label className="ad-label dr-grow">بحث<input className="ad-input" type="search" value={text} onChange={e => setText(e.target.value)} placeholder="اسم المشروع أو التصنيف…" /></label>
        <label className="ad-label">الحالة
          <select className="ad-input" value={state} onChange={e => setState(e.target.value)}>
            <option value="">الكل</option>{Object.entries(STATES).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="ad-label">الترتيب
          <select className="ad-input" value={sort} onChange={e => setSort(e.target.value)}>{Object.entries(SORTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        <div className="ad-page-actions"><button type="button" className="ad-btn ad-btn-light" disabled={!rows.length} onClick={exportXlsx}>تحميل Excel</button></div>
      </div>
      <p className="ad-help">«المجموع في الموقع» هو الرقم المكتوب في بطاقة المشروع، ونسبة الإنجاز محسوبة منه زي ما الزوار بيشوفوها. «مدفوع أونلاين» هو اللي اتدفع فعلًا من الموقع في الفترة المختارة، ومش بيتجمع على الرقم الأول تلقائيًا.</p>
      <div className="ad-card dr-table-card">
        <div className="dr-scroll">
          <table className="dr-table">
            <thead><tr>{['المشروع', 'المستهدف', 'المجموع في الموقع', 'نسبة الإنجاز', 'مدفوع أونلاين', 'التبرعات', 'آخر تبرع', 'الحالة'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map(p => (
                <tr key={p.id}>
                  <td>
                    <div className="dr-name">
                      {p.section_id ? <img src={p.image || placeholderFor([p.name, p.category])} alt="" loading="lazy" /> : <i />}
                      <div>{p.section_id ? <a href={`#/sections/${p.section_id}`} title="تعديل المشروع">{p.name || `مشروع ${p.id}`}</a> : <strong>{p.name}</strong>}{p.category && <small>{p.category}</small>}</div>
                    </div>
                  </td>
                  <td>{p.target ? num(p.target) : '—'}</td>
                  <td>{p.section_id ? num(p.raised, 2) : '—'}</td>
                  <td>{p.target ? <div className="dr-progress"><span>{percent(p.raised, p.target)}</span><div><i style={{ width: `${Math.min(100, (p.raised / p.target) * 100)}%` }} /></div></div> : '—'}</td>
                  <td><strong>{money(p.online)}</strong></td>
                  <td>{p.count ? <button type="button" className="ad-link-btn dr-link" aria-label={`اعرض تبرعات ${p.name}`} onClick={() => onPayments({ project: p.id, status: 'paid' })}>{num(p.count)}</button> : 0}</td>
                  <td>{p.last_at ? <bdi dir="ltr">{qatarTime(p.last_at).slice(0, 10)}</bdi> : '—'}</td>
                  <td>{STATES[p.state] ? <span className="dr-badge" style={{ color: STATES[p.state][1] }}>{STATES[p.state][0]}</span> : '—'}</td>
                </tr>
              ))}
            </tbody>
            {rows.length > 0 && <tfoot><tr><th scope="row">الإجمالي ({num(rows.length)})</th><td>{num(total('target'))}</td><td>{num(total('raised'), 2)}</td><td /><td><strong>{money(total('online'))}</strong></td><td colSpan={3} /></tr></tfoot>}
          </table>
        </div>
        {!rows.length && <p className="ad-help" style={{ margin: 20 }}>مفيش مشاريع بالاختيارات دي.</p>}
      </div>
    </>
  )
}
