import { useState } from 'react'

// Small charts for the donation reports, in plain HTML so they follow the page's right-to-left direction:
// time starts at the right. Each one has its numbers in a table too.

/** The first round number at or above the biggest value, with the steps up to it. */
function scale(max) {
  if (!(max > 0)) return [0, 1]
  const raw = max / 4
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = Math.max([1, 2, 2.5, 5, 10].find(s => s * pow >= raw) * pow, 1)
  const out = [0]
  while (out[out.length - 1] < max) out.push(out[out.length - 1] + step)
  return out
}

/** Columns: data is [{ key, label, tick, value, tip: [text, …] }]. Hover, tap or the arrow keys show a column's numbers. */
export function Columns({ data, title, format, height = 220, every }) {
  const [active, setActive] = useState(null)
  const ticks = scale(Math.max(...data.map(d => d.value)))
  const top = ticks[ticks.length - 1]
  const step = every || Math.ceil(data.length / 8)
  const at = active !== null && active < data.length ? data[active] : null
  const onKey = e => {
    const move = { ArrowLeft: 1, ArrowRight: -1 }[e.key]
    if (move) {
      e.preventDefault()
      setActive(i => Math.min(data.length - 1, Math.max(0, i === null ? (move > 0 ? 0 : data.length - 1) : i + move)))
    } else if (e.key === 'Escape') setActive(null)
  }
  const pick = e => {
    const box = e.currentTarget.getBoundingClientRect()
    setActive(Math.min(data.length - 1, Math.max(0, Math.floor(((box.right - e.clientX) / box.width) * data.length))))
  }
  const place = at && ((active + 0.5) / data.length) * 100
  return (
    <div className="dr-columns">
      <div className="dr-axis" style={{ height }} aria-hidden="true">
        {ticks.map(t => <span key={t} style={{ bottom: `${(t / top) * 100}%` }}>{format(t)}</span>)}
      </div>
      <div className="dr-plot-wrap">
        <div className="dr-plot" style={{ height }} tabIndex={0} role="group" aria-label={`${title}. استخدم السهمين يمين وشمال للتنقل بين الأرقام`}
          onPointerMove={pick} onPointerDown={pick} onPointerLeave={e => e.pointerType === 'mouse' && setActive(null)} onKeyDown={onKey} onBlur={() => setActive(null)}>
          {ticks.map(t => <i key={t} className="dr-grid" style={{ bottom: `${(t / top) * 100}%` }} />)}
          {data.map((d, i) => (
            <div key={d.key} className={`dr-slot ${active === i ? 'on' : ''}`}>
              {d.value > 0 && <div className="dr-column" style={{ height: `max(2px, ${(d.value / top) * 100}%)` }} />}
            </div>
          ))}
          {at && (
            <div className="dr-tip" style={{ insetInlineStart: `${place}%`, transform: `translateX(${place}%)` }}>
              <strong>{at.label}</strong>{at.tip.map(t => <span key={t}>{t}</span>)}
            </div>
          )}
        </div>
        <div className="dr-ticks" aria-hidden="true">
          {data.map((d, i) => <span key={d.key} className={!every && (i / step) % 2 ? 'dr-tick-extra' : undefined}>{i % step === 0 && <b>{d.tick}</b>}</span>)}
        </div>
        <div className="dr-sr" aria-live="polite">{at && [at.label, ...at.tip].join('، ')}</div>
      </div>
    </div>
  )
}

/** Horizontal bars with the value at the end: rows are [{ key, label, value, text, note, color }]. */
export function Bars({ rows }) {
  const max = Math.max(...rows.map(r => r.value), 0)
  return (
    <ul className="dr-bars">
      {rows.map(r => (
        <li key={r.key}>
          <div className="dr-bar-head"><span>{r.label}</span><strong>{r.text}</strong></div>
          <div className="dr-bar-track"><div style={{ width: `${max > 0 ? (r.value / max) * 100 : 0}%`, background: r.color }} /></div>
          {r.note && <small>{r.note}</small>}
        </li>
      ))}
    </ul>
  )
}

/** The chart's numbers as a table, closed at first. */
export function DataTable({ head, rows }) {
  return (
    <details className="dr-data">
      <summary>عرض الأرقام في جدول</summary>
      <div className="dr-scroll">
        <table className="dr-table">
          <thead><tr>{head.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{rows.map(r => <tr key={r[0]}>{r.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  )
}
