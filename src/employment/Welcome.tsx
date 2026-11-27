import { useState } from 'react'
import type { Lang } from '../../shared/contracts'
import { choose } from './submission'

export function Welcome({ start }: { start: (personal: boolean) => void }) {
  const [lang, setLang] = useState<Lang>(() => {
    const saved = localStorage.getItem('sakshi-v4-lang')
    return saved === 'hi-IN' || saved === 'te-IN' ? saved : 'en-IN'
  })
  const l = (en: string, te: string, hi: string) => choose(lang, en, te, hi)
  return (
    <main className="v6-welcome" lang={lang}>
      <div className="v4-brand">
        <b>sakshi.</b>
      </div>
      <label>
        {l('Your language', 'మీ భాష', 'आपकी भाषा')}
        <select
          value={lang}
          onChange={(e) => {
            const value = e.target.value as Lang
            localStorage.setItem('sakshi-v4-lang', value)
            setLang(value)
          }}
        >
          <option value="en-IN">English</option>
          <option value="te-IN">తెలుగు</option>
          <option value="hi-IN">हिन्दी</option>
        </select>
      </label>
      <h1>
        {l(
          'Speak your work and payments.',
          'మీ పని, చెల్లింపుల గురించి చెప్పండి.',
          'अपना काम और भुगतान बोलकर दर्ज करें।',
        )}
      </h1>
      <p>
        {l(
          'Keep a clear record of what remains. Start privately, without an account.',
          'బాకీ ఎంత ఉందో స్పష్టంగా తెలుసుకోండి. ఖాతా లేకుండా వ్యక్తిగతంగా ప్రారంభించండి.',
          'बाकी रकम का साफ़ हिसाब रखें। बिना खाते के निजी शुरुआत करें।',
        )}
      </p>
      <button
        className="v4-primary v4-full"
        onClick={() => {
          localStorage.setItem('sakshi-v4-lang', lang)
          start(true)
        }}
      >
        {l('Start my records', 'నా రికార్డులు ప్రారంభించు', 'मेरे रिकॉर्ड शुरू करें')}
      </button>
      <p className="v4-note">
        {l(
          'Personal records stay in this browser on this device. You can create an encrypted backup. Nothing is shared automatically.',
          'వ్యక్తిగత రికార్డులు ఈ పరికరంలోని బ్రౌజర్‌లో ఉంటాయి. ఎన్‌క్రిప్టెడ్ బ్యాకప్ చేసుకోవచ్చు. ఏదీ ఆటోమేటిక్‌గా పంచుకోము.',
          'निजी रिकॉर्ड इस डिवाइस के ब्राउज़र में रहते हैं। एन्क्रिप्टेड बैकअप बना सकते हैं। कुछ अपने आप साझा नहीं होता।',
        )}
      </p>
      <button
        className="v4-secondary v4-full"
        onClick={() => {
          localStorage.setItem('sakshi-v4-lang', lang)
          start(false)
        }}
      >
        {l(
          'Try an example / open shared records',
          'ఉదాహరణ చూడండి / ఉమ్మడి రికార్డులు తెరవండి',
          'उदाहरण आज़माएँ / साझा रिकॉर्ड खोलें',
        )}
      </button>
    </main>
  )
}
