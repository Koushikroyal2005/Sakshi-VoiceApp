import { useEffect, useRef, useState } from 'react'
import { totals, rupees, type EmploymentState } from '../../shared/employment/model'
import { useCopy, useLanguage } from './locale'

export function BalanceExplanation({ state, ids }: { state: EmploymentState; ids: string[] }) {
  const l = useCopy(),
    lang = useLanguage(),
    t = totals(state, ids)
  const [speaking, setSpeaking] = useState(false)
  const utterance = useRef<SpeechSynthesisUtterance | null>(null)
  const stop = () => {
    if (utterance.current) {
      speechSynthesis.cancel()
      utterance.current = null
    }
    setSpeaking(false)
  }
  const text =
    l('Agreed work and other earnings', 'అంగీకరించిన పని, ఇతర సంపాదన', 'सहमत काम और अन्य कमाई') +
    ': ' +
    rupees(t.earned) +
    '. ' +
    l('Agreed payments and advances', 'అంగీకరించిన చెల్లింపులు, ముందస్తు మొత్తం', 'सहमत भुगतान और अग्रिम') +
    ': ' +
    rupees(t.received) +
    '. ' +
    l('Balance across these records', 'ఈ రికార్డుల నిల్వ', 'इन रिकॉर्ड का शेष') +
    ': ' +
    rupees(t.balance) +
    '. ' +
    t.count +
    ' ' +
    l(
      'records still need agreement. These are separate from the agreed balance.',
      'రికార్డులకు అంగీకారం అవసరం. ఇవి అంగీకరించిన నిల్వకు వేరు.',
      'रिकॉर्ड पर सहमति बाकी है। ये सहमत शेष से अलग हैं।',
    )
  useEffect(() => {
    setSpeaking(false)
    return () => {
      if (utterance.current) {
        speechSynthesis.cancel()
        utterance.current = null
      }
    }
  }, [lang, text, ids.join('|')])
  return (
    <details className="v6-balance-explanation">
      <summary>{l('Explain this balance', 'ఈ నిల్వ వివరించండి', 'इस शेष का हिसाब देखें')}</summary>
      {!state.claims.some((c) => ids.includes(c.relationshipId)) ? (
        <p>
          {l(
            'No records yet. Add your first work or payment.',
            'ఇంకా రికార్డులు లేవు. మొదటి పని లేదా చెల్లింపు నమోదు చేయండి.',
            'अभी रिकॉर्ड नहीं हैं। पहला काम या भुगतान जोड़ें।',
          )}
        </p>
      ) : (
        <>
          <dl className="v6-review-fields">
            <div>
              <dt>{l('Agreed earnings', 'అంగీకరించిన సంపాదన', 'सहमत कमाई')}</dt>
              <dd>{rupees(t.earned)}</dd>
            </div>
            <div>
              <dt>
                {l(
                  'Agreed payments / advances',
                  'అంగీకరించిన చెల్లింపులు / ముందస్తు',
                  'सहमत भुगतान / अग्रिम',
                )}
              </dt>
              <dd>{rupees(t.received)}</dd>
            </div>
            <div>
              <dt>
                {l('Earnings minus payments', 'సంపాదన నుంచి చెల్లింపులు తీసివేస్తే', 'कमाई में से भुगतान घटाकर')}
              </dt>
              <dd>{rupees(t.balance)}</dd>
            </div>
          </dl>
          <p>
            {t.count > 0
              ? l(
                  `${t.count} records still need agreement and are excluded here.`,
                  `${t.count} రికార్డులకు అంగీకారం అవసరం; ఇక్కడ చేర్చలేదు.`,
                  `${t.count} रिकॉर्ड पर सहमति बाकी है; यहाँ शामिल नहीं हैं।`,
                )
              : t.balance === 0
                ? l(
                    'These agreed records are settled.',
                    'ఈ అంగీకరించిన రికార్డుల లెక్క పూర్తయింది.',
                    'इन सहमत रिकॉर्ड का हिसाब पूरा है।',
                  )
                : l(
                    'Negative balance means a credit or advance. This is not a money transfer.',
                    'మైనస్ నిల్వ క్రెడిట్ లేదా ముందస్తు మొత్తం. ఇది డబ్బు బదిలీ కాదు.',
                    'ऋणात्मक शेष का अर्थ क्रेडिट या अग्रिम है। यह पैसे का हस्तांतरण नहीं है।',
                  )}
          </p>
          {ids.length > 1 && (
            <p>
              {l(
                'This combines relationships and can offset credits against debts. Review each person separately before settling.',
                'ఇది సంబంధాలను కలుపుతుంది. చెల్లించే ముందు ప్రతి వ్యక్తి లెక్క వేరుగా చూడండి.',
                'यह कई संबंधों को जोड़ता है। भुगतान से पहले हर व्यक्ति का हिसाब अलग देखें।',
              )}
            </p>
          )}
          {'speechSynthesis' in globalThis && (
            <button
              className="v4-secondary"
              onClick={() => {
                if (speaking) {
                  stop()
                  return
                }
                const u = new SpeechSynthesisUtterance(text)
                u.lang = lang
                u.onend = u.onerror = () => {
                  if (utterance.current === u) {
                    utterance.current = null
                    setSpeaking(false)
                  }
                }
                utterance.current = u
                setSpeaking(true)
                speechSynthesis.speak(u)
              }}
            >
              {speaking
                ? l('Stop audio', 'ఆడియో ఆపు', 'आवाज़ रोकें')
                : l('Hear this calculation', 'ఈ లెక్క వినండి', 'यह हिसाब सुनें')}
            </button>
          )}
        </>
      )}
    </details>
  )
}
