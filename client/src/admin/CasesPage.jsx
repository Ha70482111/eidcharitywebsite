// حالات تراحم: everything a data-entry editor needs to add and update the cases, in one page.
import { useEffect, useState } from 'react'
import { get, post, del } from './api.js'
import { useToast, useUser, isManager, PageHead, swap, pickLabel } from './ui.jsx'
import { FieldList } from './fields.jsx'
import { ItemRow, blankFor } from './SectionEditor.jsx'
import { SECTION_TYPES } from '../shared/sectionTypes.js'

const TYPE = SECTION_TYPES.cases
const money = n => `${Number(n || 0).toLocaleString('en-US')} ر.ق`
const isDone = c => Number(c.target) > 0 && Number(c.raised) >= Number(c.target)
const FILTERS = [['all', 'الكل', () => true], ['active', 'محتاجة دعم', x => x.is_visible && !isDone(x.content)], ['done', 'اكتملت', x => isDone(x.content)], ['hidden', 'مخفية', x => !x.is_visible]]

export default function CasesPage() {
  const toast = useToast()
  const manager = isManager(useUser())
  const [section, setSection] = useState(undefined)
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(null)
  const [adding, setAdding] = useState(false)
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')

  useEffect(() => {
    get('/api/admin/cases').then(d => { setItems(d.cases); setSection(d.section) }).catch(e => toast(e.message, 'error'))
  }, [])

  if (section === undefined) return <p>جارِ التحميل…</p>
  if (!section) {
    return <>
      <PageHead title="حالات تراحم" />
      <p className="ad-help">قسم «حالات تراحم» اتحذف من الصفحة الرئيسية. {manager ? <>رجّعه من <a href="#/sections">أقسام الصفحة الرئيسية</a>: «إضافة قسم» واختار «حالات تراحم».</> : 'اطلب من مدير الموقع يرجّعه.'}</p>
    </>
  }

  const q = query.trim().toLowerCase()
  const test = FILTERS.find(([k]) => k === filter)[2]
  const shown = items.filter(x => test(x) && (!q || [x.content.number, pickLabel(x.content.name), pickLabel(x.content.category), pickLabel(x.content.details)].some(s => String(s || '').toLowerCase().includes(q))))
  const canMove = filter === 'all' && !q // moving is only clear while every case is listed

  const move = async (i, d) => {
    const next = swap(items, i, d)
    setItems(next)
    try { await post(`/api/admin/sections/${section.id}/items/reorder`, { ids: next.map(x => x.id) }) } catch (e) { toast(e.message, 'error'); setItems(items) }
  }
  const remove = async x => {
    if (!window.confirm(`حذف الحالة رقم ${x.content.number} نهائيًا؟ لو عايزها تختفي من الموقع بس، استخدم «مخفي».`)) return
    try { await del(`/api/admin/items/${x.id}`); setItems(l => l.filter(y => y.id !== x.id)); toast('تم حذف الحالة') } catch (e) { toast(e.message, 'error') }
  }

  return (
    <>
      <PageHead title="حالات تراحم">
        <a className="ad-btn ad-btn-light" href="/cases" target="_blank" rel="noopener">عرض الحالات ↗</a>
        {manager && <a className="ad-btn ad-btn-light" href={`#/sections/${section.id}`}>عنوان القسم وإعداداته</a>}
        {!adding && <button type="button" className="ad-btn ad-btn-primary" onClick={() => setAdding(true)}>+ إضافة حالة</button>}
      </PageHead>
      <p className="ad-help">الترتيب هنا هو ترتيب ظهور الحالات في الموقع. حفاظًا على الخصوصية، اكتب وصف الحالة من غير اسم صاحبها ولا رقمه الشخصي.</p>
      {!section.is_visible && <p className="ad-error">قسم «حالات تراحم» مخفي من الموقع دلوقتي، فالحالات مش ظاهرة للزوار.</p>}

      {adding && <NewCase sectionId={section.id} onClose={() => setAdding(false)} onAdded={x => { setItems(l => [...l, { ...x, online: 0 }]); setAdding(false); setFilter('all'); setQuery('') }} />}

      {items.length > 0 && (
        <div className="ad-cases-tools">
          <input className="ad-input" type="search" placeholder="ابحث برقم الحالة أو العنوان" aria-label="ابحث في الحالات" value={query} onChange={e => setQuery(e.target.value)} />
          <div role="group" aria-label="تصفية الحالات" className="ad-row-actions">
            {FILTERS.map(([k, label, fn]) => (
              <button key={k} type="button" className={`ad-btn ${filter === k ? 'ad-btn-primary' : 'ad-btn-light'}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>{label} ({items.filter(fn).length})</button>
            ))}
          </div>
        </div>
      )}

      {!items.length ? !adding && <p className="ad-help">لسه ما فيش حالات. اضغط «إضافة حالة»، وأول حالة ظاهرة هتخلي القسم يظهر في الصفحة الرئيسية.</p>
        : !shown.length ? <p className="ad-help">لا توجد حالات مطابقة.</p> : (
          <ul className="ad-rows">
            {shown.map(x => {
              const c = x.content
              return (
                <ItemRow key={x.id} item={x} index={items.indexOf(x)} count={canMove ? items.length : 0} type={TYPE} open={open === x.id}
                  onToggleOpen={() => setOpen(open === x.id ? null : x.id)} onMove={move} onRemove={() => remove(x)}
                  onChange={n => setItems(l => l.map(y => (y.id === n.id ? { ...y, ...n } : y)))}
                  meta={<>رقم {c.number} · جُمع {money(c.raised)} من {money(c.target)}{isDone(c) ? ' · اكتملت' : ''}{x.online > 0 && ` · اتدفع لها أونلاين من الموقع ${money(x.online)}`}</>} />
              )
            })}
          </ul>
        )}
    </>
  )
}

function NewCase({ sectionId, onAdded, onClose }) {
  const toast = useToast()
  const [draft, setDraft] = useState(() => blankFor(TYPE.item.fields))
  const [busy, setBusy] = useState(false)
  const save = async is_visible => {
    setBusy(true)
    try {
      const x = await post(`/api/admin/sections/${sectionId}/items`, { content: draft, is_visible })
      toast(is_visible ? `الحالة رقم ${x.content.number} ظهرت في الموقع` : `الحالة رقم ${x.content.number} اتحفظت مخفية`)
      onAdded(x)
    } catch (e) { toast(e.message, 'error'); setBusy(false) }
  }
  return (
    <form className="ad-card" onSubmit={e => { e.preventDefault(); save(true) }}>
      <div className="ad-card-head"><h2>حالة جديدة</h2></div>
      <FieldList fields={TYPE.item.fields} value={draft} onChange={setDraft} />
      <div className="ad-form-actions">
        <button className="ad-btn ad-btn-primary" disabled={busy}>{busy ? 'جارِ الحفظ…' : 'حفظ ونشر الحالة'}</button>
        <button type="button" className="ad-btn ad-btn-light" disabled={busy} onClick={() => save(false)}>حفظ من غير نشر</button>
        <button type="button" className="ad-btn ad-btn-light" disabled={busy} onClick={onClose}>إلغاء</button>
      </div>
    </form>
  )
}
