import type { Lang } from '../../shared/contracts'

export type SubmissionResult =
  false | { status: 'practice' | 'submitted' | 'queued'; commandId: string }
export type Submit = (type: string, data: Record<string, unknown>) => Promise<SubmissionResult>
export const choose = (lang: Lang, en: string, te: string, hi: string) =>
  lang === 'te-IN' ? te : lang === 'hi-IN' ? hi : en

export function submissionMessage(result: SubmissionResult, lang: Lang): string {
  if (!result)
    return choose(
      lang,
      'Could not save. Review the error before trying again.',
      'సేవ్ కాలేదు. మళ్లీ ప్రయత్నించే ముందు లోపాన్ని చూడండి.',
      'सेव नहीं हुआ। दोबारा कोशिश करने से पहले गलती देखें।',
    )
  if (result.status === 'queued')
    return choose(
      lang,
      'Saved on this device. Waiting to confirm delivery. You do not need to enter it again.',
      'ఈ పరికరంలో సేవ్ అయింది. పంపినట్లు నిర్ధారణ కోసం వేచి ఉంది. మళ్లీ నమోదు చేయనవసరం లేదు.',
      'इस डिवाइस पर सेव है। पहुँचने की पुष्टि बाकी है। दोबारा दर्ज करने की ज़रूरत नहीं है।',
    )
  if (result.status === 'practice')
    return choose(
      lang,
      'Practice record saved. Switch to the other person to review it.',
      'సాధన రికార్డు సేవ్ అయింది. సమీక్షించడానికి అవతలి వ్యక్తికి మారండి.',
      'अभ्यास रिकॉर्ड सेव हुआ। समीक्षा के लिए दूसरे व्यक्ति पर जाएँ।',
    )
  return choose(
    lang,
    'Saved to your shared records. Check the record for acknowledgement status.',
    'మీ ఉమ్మడి రికార్డుల్లో సేవ్ అయింది. అంగీకార స్థితిని రికార్డులో చూడండి.',
    'साझा रिकॉर्ड में सेव हुआ। स्वीकृति की स्थिति रिकॉर्ड में देखें।',
  )
}
