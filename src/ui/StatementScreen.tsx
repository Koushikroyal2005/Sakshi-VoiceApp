import { tr } from '../conversation/engine'
import { useState } from 'react'
import { ShieldCheck, MessageCircle, Download } from 'lucide-react'
import { type Lang, type Entry, dateLabel, dateAgo, today, money } from '../ledger'
import { createStatement, statementText } from '../domain/statement'
import type { StatementExporter } from '../domain/export'
export function StatementScreen({
  demo,
  lang,
  rows,
  names,
  selected,
  setSelected,
  share,
  exporter,
}: {
  demo: boolean
  lang: Lang
  rows: Entry[]
  names: string[]
  selected: string
  setSelected: (name: string) => void
  share: (text: string) => void
  exporter: StatementExporter
}) {
  const [from, setFrom] = useState(dateAgo(30)),
    [to, setTo] = useState(today()),
    [exporting, setExporting] = useState(false),
    [error, setError] = useState('')
  async function download() {
    if (exporting) return
    setExporting(true)
    setError('')
    try {
      await exporter.download(statement)
    } catch {
      setError('PDF download could not complete. Please retry.')
    } finally {
      setExporting(false)
    }
  }
  const statement = createStatement(rows, selected, from, to, demo),
    { opening, total } = statement
  const l = (en: string, te: string, hi: string) => tr(lang, en, te, hi)
  return (
    <>
      <div className="page-title">
        <div className="eyebrow">YOUR PROOF</div>
        <h1>{l('Wage statement', 'వేతన స్టేట్‌మెంట్', 'मजदूरी स्टेटमेंट')}</h1>
        <p>Share a clear, dated record of your work.</p>
      </div>
      <section className="statement-settings">
        <label>
          EMPLOYER
          <select value={selected} onChange={(e) => setSelected(e.target.value)}>
            {names.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <div className="date-grid">
          <label>
            FROM
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            TO
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
      </section>
      <section className="paper">
        <div className="paper-top">
          <div className="paper-logo">
            <ShieldCheck size={23} /> sakshi.
          </div>
          <span>WORKER-MAINTAINED RECORD{demo ? ' · DEMO' : ''}</span>
        </div>
        <h2>{selected}</h2>
        <p>{from && to ? dateLabel(from) + ' — ' + dateLabel(to) : 'Select date range'}</p>
        <div className="opening">
          Opening balance <b>{money(opening)}</b>
        </div>
        {!statement.valid ? (
          <p>Select a valid date range.</p>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Work</th>
                    <th>Agreed</th>
                    <th>Paid</th>
                    <th>Pending</th>
                  </tr>
                </thead>
                <tbody>
                  {statement.rows.map((r) => {
                    return (
                      <tr key={r.id}>
                        <td>{dateLabel(r.date)}</td>
                        <td>{r.work}</td>
                        <td>{money(r.agreed)}</td>
                        <td>{money(r.paid)}</td>
                        <td>{money(r.pending)}</td>
                      </tr>
                    )
                  })}
                  {!statement.rows.length && (
                    <tr>
                      <td colSpan={5}>No transactions in this range.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="paper-total">
              <span>Total Pending</span>
              <strong>{money(total)}</strong>
            </div>
          </>
        )}
        <div className="disclaimer">
          <ShieldCheck size={16} /> Self-reported record, not independently verified.
        </div>
      </section>
      <button
        className="primary full export"
        disabled={!statement.valid || !selected}
        onClick={() => share(statementText(statement))}
      >
        <MessageCircle size={21} /> {l('Share on WhatsApp', 'WhatsApp లో పంపండి', 'WhatsApp पर भेजें')}
      </button>
      <button
        className="secondary full export"
        disabled={!statement.valid || !selected || exporting}
        onClick={download}
      >
        <Download size={21} />{' '}
        {exporting ? 'Preparing PDF…' : l('Download PDF', 'PDF డౌన్‌లోడ్', 'PDF डाउनलोड')}
      </button>
      {error && (
        <p role="alert" className="inline-hint">
          {error}
        </p>
      )}
    </>
  )
}
