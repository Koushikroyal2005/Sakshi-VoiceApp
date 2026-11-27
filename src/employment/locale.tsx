import { createContext, useContext } from 'react'
import type { Lang } from '../../shared/contracts'
import { choose } from './submission'
export const UiLanguage = createContext<Lang>('en-IN')
export const useLanguage = () => useContext(UiLanguage)
export function useCopy() {
  const lang = useLanguage()
  return (en: string, te: string, hi: string) => choose(lang, en, te, hi)
}
