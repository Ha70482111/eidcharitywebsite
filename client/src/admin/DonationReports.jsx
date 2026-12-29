import { useEffect, useState } from 'react'
import { get } from './api.js'
import { useToast } from './ui.jsx'
import { Columns, Bars, DataTable } from './charts.jsx'
import { STATUS, WEEKDAYS, num, money, compact, percent, dayName, qatarTime, query } from './donationTools.js'
import { downloadXlsx } from './xlsx.js'

const TYPES = { project: 'مشاريع محددة', general: 'تبرع عام', gift: 'هدايا (أغلى هدية)' }
const SIZES = { 0: 'أقل من 50', 50: 'من 50 لأقل من 100', 100: 'من 100 لأقل من 500', 500: 'من 500 لأقل من 1,000', 1000: 'من 1,000 لأقل من 5,000', 5000: '5,000 أو أكثر' }
const hourName = h => `${h % 12 || 12} ${h < 12 ? 'ص' : 'م'}`
const times = n => `${num(n)} ${n >= 3 && n <= 10 ? 'تبرعات' : 'تبرع'}`

function Change({ now, before }) {
  if (before === undefined) return null
  if (!before) return <small className="dr-change">{now ? 'مفيش تبرعات في الفترة السابقة' : 'زي الفترة السابقة'}</small>
  const p = Math.round(((now - before) / before) * 100)
  if (!p) return <small className="dr-change">زي الفترة السابقة</small>
  return <small className={`dr-change ${p > 0 ? 'up' : 'down'}`}><b>{p > 0 ? '▲' : '▼'} {num(Math.abs(p))}%</b> عن الفترة السابقة</small>
}

function Tile({ label, value, children, main }) {
  return <div className={`dr-tile ${main ? 'dr-tile-main' : ''}`}><span>{label}</span><strong>{value}</strong>{children}</div>
}

function Card({ title, note, wide, children }) {
  return (
    <section className={`ad-card dr-card ${wide ? 'dr-wide' : ''}`}>
      <div className="ad-card-head"><h2>{title}</h2>{note && <span className="dr-note">{note}</span>}</div>
      {children}
    </section>
  )
}

export default function DonationReports({ range, test, reload, onLoaded, onPayments }) {
  const toast = useToast()
  const [r, setR] = useState(null)
  const [busy, setBusy] = useState(true)
  const [by, setBy] = useState('amount')
  const qs = query({ ...range, test: test && 1 })
  useEffect(() => {
    let live = true
    setBusy(true)
    get(`/api/admin/donations/report?${qs}`)
      .then(d => { if (live) { setR(d); onLoaded(d) } })
      .catch(e => { if (live) toast(e.message, 'error') })
      .finally(() => { if (live) setBusy(false) })
    return () => { live = false }
  }, [qs, reload])
  if (!r) return <p>{busy ? 'جارِ التحميل…' : 'تعذر تحميل التقرير. جرّب «تحديث».'}</p>

  const tries = Object.values(r.statuses).reduce((n, s) => n + s.count, 0)
  const finished = ['paid', 'refunded', 'review'].reduce((n, s) => n + (r.statuses[s]?.count || 0), 0)
  const byCount = by === 'count'
  const share = x => percent(x.amount, r.amount)
  const amountBars = (rows, label) => rows.map(x => ({ key: x.key, label: label(x), value: x.amount, text: money(x.amount), note: `${times(x.count)} · ${share(x)} من الإجمالي` }))
  const column = (x, label, tick) => ({ key: x.key, label, tick, value: byCount ? x.count : x.amount, tip: [money(x.amount), times(x.count)] })
  const timeName = k => dayName(k)
  const best = r.series.reduce((a, b) => (b.amount > (a?.amount || 0) ? b : a), null)

  const exportXlsx = () => {
    const rows = [
    ['تقرير التبرعات', `من ${r.from} إلى ${r.to}`, test ? 'عمليات تجريبية' : ''], [],
    ['إجمالي المحصّل (ر.ق)', r.amount], ['عدد التبرعات', r.count], ['متوسط التبرع (ر.ق)', r.count ? Number((r.amount / r.count).toFixed(2)) : 0], ['أكبر تبرع (ر.ق)', r.max],
    ['عدد المتبرعين', r.donors], ['متبرعون تبرعوا أكثر من مرة', r.repeat_donors], ['نسبة إتمام الدفع', percent(finished, tries)], [],
    ['الحالة', 'عدد العمليات', 'المبلغ (ر.ق)'], ...Object.entries(r.statuses).map(([k, s]) => [STATUS[k]?.[0] || k, s.count, s.amount]), [],
    [r.by === 'day' ? 'اليوم' : 'الشهر', 'عدد التبرعات', 'المبلغ (ر.ق)'], ...r.series.map(x => [timeName(x.key), x.count, x.amount]), [],
    ['المشروع', 'عدد التبرعات', 'المبلغ (ر.ق)'], ...r.projects.map(x => [x.name, x.count, x.amount]), [],
    ['نوع التبرع', 'عدد التبرعات', 'المبلغ (ر.ق)'], ...r.types.map(x => [TYPES[x.key], x.count, x.amount]), [],
    ['وسيلة الدفع', 'عدد التبرعات', 'المبلغ (ر.ق)'], ...r.cards.map(x => [x.key || 'غير محددة', x.count, x.amount]), [],
    ['حجم التبرع (ر.ق)', 'عدد التبرعات', 'المبلغ (ر.ق)'], ...r.sizes.map(x => [SIZES[x.key], x.count, x.amount]), [],
    ['يوم الأسبوع', 'عدد التبرعات', 'المبلغ (ر.ق)'], ...r.weekdays.map(x => [WEEKDAYS[x.key], x.count, x.amount]), [],
    ['الساعة (بتوقيت قطر)', 'عدد التبرعات', 'المبلغ (ر.ق)'], ...r.hours.map(x => [hourName(Number(x.key)), x.count, x.amount]), [],
    ['أكبر المتبرعين', 'الجوال', 'عدد التبرعات', 'المبلغ (ر.ق)', 'آخر تبرع'], ...r.top_donors.map(d => [d.name, d.phone, d.count, d.amount, qatarTime(d.last_at)]),
    ]
    // a heading is the row after an empty one
    downloadXlsx(`تقرير التبرعات ${r.from} - ${r.to}`, rows, { sheet: 'تقرير التبرعات', table: false, heads: rows.map((_, i) => i).filter(i => i === 0 || (i > 8 && !rows[i - 1].length)) })
  }

  return (
    <div className="dr-report" aria-busy={busy} style={{ opacity: busy ? 0.55 : 1 }}>
      <div className="dr-print-head">
        <img src="/logo.svg" alt="" />
        <div><h1>تقرير التبرعات{test && ' (عمليات تجريبية)'}</h1><p>من {dayName(r.from)} إلى {dayName(r.to)}</p></div>
      </div>
      <div className="dr-bar-line">
        <p className="dr-period">من <b>{dayName(r.from)}</b> إلى <b>{dayName(r.to)}</b>{r.prev && <span> · المقارنة بالفترة من {dayName(r.prev.from)} إلى {dayName(r.prev.to)}</span>}</p>
        <div className="ad-page-actions dr-no-print">
          <button type="button" className="ad-btn ad-btn-light" onClick={() => window.print()}>طباعة أو حفظ PDF</button>
          <button type="button" className="ad-btn ad-btn-primary" onClick={exportXlsx}>تحميل Excel</button>
        </div>
      </div>

      {r.statuses.review && (
        <div className="ad-card dr-alert" role="note">
          <span><b>{num(r.statuses.review.count)}</b> من العمليات محتاجة مراجعة: المبلغ عند SkipCash مختلف عن المسجل هنا، ومش محسوبة في الإجمالي.</span>
          <button type="button" className="ad-btn ad-btn-light dr-no-print" onClick={() => onPayments({ status: 'review' })}>اعرضها</button>
        </div>
      )}

      <div className="dr-tiles">
        <Tile main label="إجمالي المحصّل" value={money(r.amount)}><Change now={r.amount} before={r.prev?.amount} /></Tile>
        <Tile label="عدد التبرعات" value={num(r.count)}><Change now={r.count} before={r.prev?.count} /></Tile>
        <Tile label="متوسط التبرع" value={money(r.count ? r.amount / r.count : 0)}><small>أكبر تبرع: {money(r.max)}</small></Tile>
        <Tile label="عدد المتبرعين" value={num(r.donors)}><small>{num(r.repeat_donors)} منهم تبرعوا أكثر من مرة</small></Tile>
        <Tile label="نسبة إتمام الدفع" value={percent(finished, tries)}><small>{num(finished)} من {num(tries)} محاولة</small></Tile>
      </div>

      {tries === 0 ? <div className="ad-card"><p className="ad-help" style={{ margin: 0 }}>مفيش عمليات {test ? 'تجريبية ' : ''}في الفترة دي. جرّب «كل الفترة».</p></div> : (
        <div className="dr-cards">
          <Card wide title={`التبرعات ${r.by === 'day' ? 'يوم بيوم' : 'شهر بشهر'}`}
            note={best && best.amount > 0 && `${r.by === 'day' ? 'أعلى يوم' : 'أعلى شهر'}: ${timeName(best.key)} (${money(best.amount)})`}>
            <div className="dr-toggle dr-no-print" role="group" aria-label="اعرض الرسوم حسب">
              {[['amount', 'المبلغ (ر.ق)'], ['count', 'عدد التبرعات']].map(([k, l]) => <button key={k} type="button" aria-pressed={by === k} onClick={() => setBy(k)}>{l}</button>)}
            </div>
            <Columns title="التبرعات عبر الوقت" format={compact} data={r.series.map(x => column(x, timeName(x.key), dayName(x.key, r.by !== 'day')))} height={240} />
            <DataTable head={[r.by === 'day' ? 'اليوم' : 'الشهر', 'عدد التبرعات', 'المبلغ']} rows={r.series.map(x => [timeName(x.key), num(x.count), money(x.amount)])} />
          </Card>

          <Card title="أكثر المشاريع تحصيلًا" note={r.projects.length > 8 && `أول 8 من ${num(r.projects.length)}`}>
            {r.projects.length ? <Bars rows={amountBars(r.projects.slice(0, 8), x => x.name)} /> : <p className="ad-help">مفيش تبرعات مدفوعة في الفترة دي.</p>}
          </Card>
          <Card title="حالات عمليات الدفع" note={`${num(tries)} عملية`}>
            <Bars rows={Object.keys(STATUS).filter(k => r.statuses[k]).map(k => ({
              key: k, label: STATUS[k][0], color: STATUS[k][1], value: r.statuses[k].count, text: num(r.statuses[k].count),
              note: `${percent(r.statuses[k].count, tries)} من العمليات · ${money(r.statuses[k].amount)}`,
            }))} />
          </Card>

          {r.count > 0 && <>
            <Card title="نوع التبرع"><Bars rows={amountBars(r.types, x => TYPES[x.key])} /></Card>
            <Card title="وسيلة الدفع"><Bars rows={amountBars(r.cards, x => x.key || 'غير محددة')} /></Card>
            <Card title="حجم التبرعات" note="عدد التبرعات حسب المبلغ بالريال">
              <Bars rows={r.sizes.map(x => ({ key: x.key, label: SIZES[x.key], value: x.count, text: num(x.count), note: x.count > 0 && money(x.amount) }))} />
            </Card>
            <Card title="أيام الأسبوع" note={byCount ? 'عدد التبرعات' : 'المبلغ بالريال'}>
              <Columns title="التبرعات حسب أيام الأسبوع" format={compact} every={1} data={r.weekdays.map(x => column(x, WEEKDAYS[x.key], WEEKDAYS[x.key].replace(/^ال/, '')))} />
              <DataTable head={['اليوم', 'عدد التبرعات', 'المبلغ']} rows={r.weekdays.map(x => [WEEKDAYS[x.key], num(x.count), money(x.amount)])} />
            </Card>
            <Card wide title="ساعات اليوم" note={`${byCount ? 'عدد التبرعات' : 'المبلغ بالريال'}، بتوقيت قطر`}>
              <Columns title="التبرعات حسب ساعات اليوم" format={compact} every={3} height={180} data={r.hours.map(x => column(x, `الساعة ${hourName(Number(x.key))}`, hourName(Number(x.key))))} />
              <DataTable head={['الساعة', 'عدد التبرعات', 'المبلغ']} rows={r.hours.map(x => [hourName(Number(x.key)), num(x.count), money(x.amount)])} />
            </Card>
            <Card wide title="أكبر المتبرعين" note="المتبرع بيتعرف برقم الجوال">
              <div className="dr-scroll">
                <table className="dr-table">
                  <thead><tr>{['#', 'المتبرع', 'الجوال', 'عدد التبرعات', 'الإجمالي', 'آخر تبرع'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
                  <tbody>{r.top_donors.map((d, i) => (
                    <tr key={d.phone}>
                      <td>{i + 1}</td><td><button type="button" className="ad-link-btn dr-link" onClick={() => onPayments({ q: d.phone })}>{d.name}</button></td>
                      <td><bdi dir="ltr">{d.phone}</bdi></td><td>{num(d.count)}</td><td><strong>{money(d.amount)}</strong></td><td><bdi dir="ltr">{qatarTime(d.last_at)}</bdi></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
          </>}
        </div>
      )}
    </div>
  )
}
