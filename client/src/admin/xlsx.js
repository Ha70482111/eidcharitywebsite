// Writes a real .xlsx file in the browser: one right-to-left sheet of text and numbers. An .xlsx is a zip of XML files.

const CRC = Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xEDB88320 : n >>> 1; return n >>> 0 })
const crc32 = bytes => { let c = 0xFFFFFFFF; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0 }

/** A zip without compression: files is [[path, text], …]. */
function zip(files) {
  const enc = new TextEncoder()
  const le = (...pairs) => { // [value, bytes] pairs, little-endian
    const out = []
    for (const [v, n] of pairs) for (let i = 0; i < n; i++) out.push(Math.floor(v / 2 ** (8 * i)) & 255)
    return new Uint8Array(out)
  }
  const parts = []
  const index = []
  let at = 0
  for (const [path, text] of files) {
    const name = enc.encode(path)
    const data = enc.encode(text)
    // version, flags (UTF-8 names), no compression, 1 January 2020 00:00, checksum, sizes, name length, no extra field
    const info = [[20, 2], [0x0800, 2], [0, 2], [0, 2], [0x5021, 2], [crc32(data), 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]]
    parts.push(le([0x04034B50, 4], ...info), name, data)
    index.push(le([0x02014B50, 4], [20, 2], ...info, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]), name)
    at += 30 + name.length + data.length
  }
  const size = index.reduce((n, p) => n + p.length, 0)
  return new Blob([...parts, ...index, le([0x06054B50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [at, 4], [0, 2])],
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

const esc = s => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const letter = i => (i >= 26 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))
const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const NS = 'http://schemas.openxmlformats.org'
const STYLES = `${X}<styleSheet xmlns="${NS}/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>`
  + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF8A0047"/></patternFill></fill></fills>'
  + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
  + '<cellXfs count="5"><xf xfId="0" applyAlignment="1"><alignment horizontal="right"/></xf><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
  + '<xf xfId="0" numFmtId="4" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right"/></xf><xf xfId="0" numFmtId="3" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right"/></xf>'
  + '<xf xfId="0" applyAlignment="1"><alignment horizontal="right" readingOrder="2"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'

/**
 * The file's bytes as a Blob. rows are arrays of strings and numbers; heads are the row numbers (from 0) that are
 * column headings; money lists the columns with two decimals; table freezes the first row and adds filters to it.
 */
export function xlsxBlob(sheet, rows, { heads = [0], money = [], table = true } = {}) {
  const cols = Math.max(...rows.map(r => r.length), 1)
  const widths = Array.from({ length: cols }, (_, i) => Math.min(60, Math.max(8, ...rows.map(r => String(r[i] ?? '').length + 3).slice(0, 5000))))
  const body = rows.map((r, y) => `<row r="${y + 1}"${heads.includes(y) ? ' ht="22" customHeight="1"' : ''}>${r.map((v, x) => {
    const at = `r="${letter(x)}${y + 1}"`
    if (heads.includes(y)) return `<c ${at} s="1" t="inlineStr"><is><t>${esc(String(v ?? ''))}</t></is></c>`
    if (v === '' || v == null) return ''
    if (typeof v === 'number' && Number.isFinite(v)) return `<c ${at} s="${money.includes(x) || (!table && !Number.isInteger(v)) ? 2 : table ? 0 : 3}"><v>${v}</v></c>`
    return `<c ${at} s="${/[\u0600-\u06FF]/.test(v) ? 4 : 0}" t="inlineStr"><is><t xml:space="preserve">${esc(String(v).slice(0, 32000))}</t></is></c>`
  }).join('')}</row>`).join('')
  const range = `A1:${letter(cols - 1)}${rows.length}`
  const name = esc(sheet.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31))
  return zip([
    ['[Content_Types].xml', `${X}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ['xl/worksheets/sheet1.xml', `${X}<worksheet xmlns="${NS}/spreadsheetml/2006/main"><dimension ref="${range}"/><sheetViews><sheetView rightToLeft="1" workbookViewId="0">${table ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews>`
      + `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData>${table ? `<autoFilter ref="${range}"/>` : ''}</worksheet>`],
  ])
}

export function downloadXlsx(name, rows, options) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(xlsxBlob(options?.sheet || name, rows, options))
  a.download = `${name}.xlsx`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
