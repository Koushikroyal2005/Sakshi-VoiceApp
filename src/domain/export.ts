import { dateLabel } from '../ledger'
import type { Statement } from './statement'
export interface StatementExporter {
  download(statement: Statement): Promise<void>
}
export class PdfStatementExporter implements StatementExporter {
  async download(s: Statement) {
    if (!s.valid) return
    const { jsPDF } = await import('jspdf')
    const doc = new jsPDF(),
      rs = (n: number) => 'Rs. ' + n.toFixed(2)
    doc.setFillColor('#174d3d')
    doc.rect(0, 0, 210, 33, 'F')
    doc.setTextColor(255)
    doc.setFontSize(24)
    doc.text('Sakshi', 14, 15)
    doc.setFontSize(11)
    doc.text('Worker-Maintained Record' + (s.demo ? ' | DEMO SAMPLE' : ''), 14, 24)
    doc.setTextColor(30)
    const label = (text: string, x: number, y: number, maxWidth: number, size: number) => {
      // Use the browser's native text shaping for Telugu/Hindi labels.
      if (/^[\x20-\x7e]*$/.test(text)) {
        doc.text(text, x, y, { maxWidth })
        return
      }
      const canvas = document.createElement('canvas'),
        ctx = canvas.getContext('2d')
      if (!ctx) {
        doc.text('[Name in local script]', x, y)
        return
      }
      const font = `${size * 4}px "Noto Sans Telugu","Noto Sans Devanagari",Arial,sans-serif`
      ctx.font = font
      const w = Math.ceil(ctx.measureText(text).width) + 10
      canvas.width = Math.max(1, w)
      canvas.height = Math.ceil(size * 6)
      ctx.font = font
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#1e1e1e'
      ctx.fillText(text, 4, canvas.height / 2)
      const width = Math.min(maxWidth, (canvas.width / 4) * 0.3528),
        height = (width * canvas.height) / canvas.width
      doc.addImage(canvas.toDataURL('image/png'), 'PNG', x, y - height * 0.72, width, height)
    }
    doc.setFontSize(15)
    label(s.employer, 14, 45, 180, 15)
    doc.setFontSize(10)
    doc.text(dateLabel(s.from) + ' – ' + dateLabel(s.to), 14, 53)
    doc.text('Opening balance: ' + rs(s.opening), 14, 62)
    let y = 75
    const header = () => {
      doc.setFillColor('#e9eee8')
      doc.rect(12, y - 5, 186, 9, 'F')
      ;['Date', 'Work', 'Agreed', 'Paid', 'Pending'].forEach((v, k) =>
        doc.text(v, [14, 52, 100, 135, 168][k], y),
      )
      y += 11
    }
    header()
    for (const row of s.rows) {
      if (y > 268) {
        doc.addPage()
        y = 20
        header()
      }
      ;[
        dateLabel(row.date),
        row.work.slice(0, 24),
        rs(row.agreed),
        rs(row.paid),
        rs(row.pending),
      ].forEach((v, k) =>
        k === 1 ? label(v, 52, y, 44, 10) : doc.text(v, [14, 52, 100, 135, 168][k], y),
      )
      y += 9
    }
    if (y > 265) {
      doc.addPage()
      y = 20
    }
    doc.setFontSize(13)
    doc.text('Total Pending: ' + rs(s.total), 14, y + 5)
    doc.setFontSize(9)
    doc.text('Self-reported local record. Not an independent verification of payment.', 14, y + 16)
    doc.save('Sakshi-' + s.employer.replace(/[^a-zA-Z0-9]+/g, '-') + '.pdf')
  }
}
