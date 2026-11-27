import { tr } from '../conversation/engine'
import { useState } from 'react'
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Check,
  MessageCircle,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react'
import { type Lang, type Entry, dateLabel, dateAgo, money, balance, forEmployer } from '../ledger'
export function LedgerScreen({
  lang,
  reverseEntry,
  rows,
  names,
  openStatement,
  shareEntry,
}: {
  lang: Lang
  reverseEntry: (id: string) => Promise<void>
  rows: Entry[]
  names: string[]
  openStatement: (name: string) => void
  shareEntry: (r: Entry) => void
}) {
  const [expanded, setExpanded] = useState<string | null>(null),
    [filter, setFilter] = useState('all')
  const l = (en: string, te: string, hi: string) => tr(lang, en, te, hi)
  const reversed = new Set(rows.map((r) => r.reversesId))
  const [review, setReview] = useState<string | null>(null)
  const [reversing, setReversing] = useState(false)
  return (
    <>
      <div className="page-title">
        <div className="eyebrow">YOUR RECORDS</div>
        <h1>{l('Wage ledger', 'వేతన లెక్కలు', 'मजदूरी बही')}</h1>
        <p>Every workday and payment, in one place.</p>
      </div>
      <div className="summary">
        <div>
          <div className="eyebrow">TOTAL PENDING</div>
          <div className="total">{money(balance(rows))}</div>
          <div className="summary-sub">{rows.length} recorded transactions</div>
        </div>
        <BookOpen size={32} />
      </div>
      <div className="section-title ledger-filter">
        <h2>{l('Employers', 'యజమానులు', 'नियोक्ता')}</h2>
        <select
          aria-label="Filter history"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">All dates</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </select>
      </div>
      {!names.length && (
        <p className="workspace-note">
          {l(
            'No personal records yet. Speak to add work or payment.',
            'ఇంకా రికార్డులు లేవు. మాట్లాడి నమోదు చేయండి.',
            'अभी रिकॉर्ड नहीं हैं। बोलकर जोड़ें।',
          )}
        </p>
      )}
      {names.map((name, i) => {
        const rs = forEmployer(rows, name),
          b = balance(rs)
        return (
          <section className="employer" key={name}>
            <button
              className="employer-head"
              onClick={() => setExpanded(expanded === name ? null : name)}
              aria-expanded={expanded === name}
            >
              <div className={'avatar a' + i}>{name.replace('Mrs. ', '')[0]}</div>
              <div className="employer-name">
                <b>{name}</b>
                <small>{rs.filter((r) => r.type === 'WORK_LOGGED').length} work entries</small>
              </div>
              <div className="amount">
                <b>{money(b)}</b>
                <small>{b > 0 ? 'Pending' : b === 0 ? 'Settled' : 'Credit'}</small>
              </div>
              <ChevronDown size={19} className={expanded === name ? 'flipped' : ''} />
            </button>
            {expanded === name && (
              <div className="history">
                {rs
                  .filter((r) => filter === 'all' || r.date >= dateAgo(Number(filter)))
                  .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
                  .map((r) => (
                    <div className="history-row" key={r.id}>
                      <div className="history-icon">
                        {r.type === 'WORK_LOGGED' ? (
                          <ArrowUpRight size={19} />
                        ) : (
                          <ArrowDownLeft size={19} />
                        )}
                      </div>
                      <div className="history-info">
                        <b>{r.work}</b>
                        {reversed.has(r.id) && (
                          <small className="reversed">Reversed · original kept</small>
                        )}
                        <small>
                          {dateLabel(r.date)} ·{' '}
                          {new Date(r.timestamp).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                            timeZone: 'Asia/Kolkata',
                          })}
                        </small>
                        {r.shared && (
                          <small className="shared">
                            <Check size={13} /> WhatsApp opened
                          </small>
                        )}
                      </div>
                      <div className="history-right">
                        <b>{money(r.agreed - r.paid)}</b>
                        <button
                          className="share-small"
                          aria-label="Share record on WhatsApp"
                          onClick={() => shareEntry(r)}
                        >
                          <MessageCircle size={19} />
                        </button>
                      </div>
                      {r.type !== 'TRANSACTION_REVERSED' && !reversed.has(r.id) && (
                        <div className="reversal-action">
                          {review === r.id ? (
                            <>
                              <p>
                                {l(
                                  'Reverse this entry? The original stays in history.',
                                  'ఈ రికార్డును రద్దు చేయాలా? అసలు రికార్డు ఉంటుంది.',
                                  'यह प्रविष्टि उलटें? मूल रिकॉर्ड रहेगा।',
                                )}
                              </p>
                              <div className="actions">
                                <button
                                  className="secondary"
                                  disabled={reversing}
                                  onClick={async () => {
                                    setReversing(true)
                                    try {
                                      await reverseEntry(r.id)
                                      setReview(null)
                                    } finally {
                                      setReversing(false)
                                    }
                                  }}
                                >
                                  {l('Confirm reversal', 'రద్దు నిర్ధారించండి', 'उलटने की पुष्टि')}
                                </button>
                                <button
                                  className="secondary"
                                  disabled={reversing}
                                  onClick={() => setReview(null)}
                                >
                                  {l('Keep', 'ఉంచండి', 'रखें')}
                                </button>
                              </div>
                            </>
                          ) : (
                            <button className="text-button" onClick={() => setReview(r.id)}>
                              {l('Correct / reverse', 'సవరించు / రద్దు', 'सुधारें / उलटें')}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                <button className="secondary full" onClick={() => openStatement(name)}>
                  View statement <ChevronRight size={18} />
                </button>
              </div>
            )}
          </section>
        )
      })}
    </>
  )
}
