import { createContext, useContext } from 'react';
import { DAYS, translate } from './i18n';

// nativeRTL is what the OS is currently doing; rows and alignment are computed against it,
// so switching language takes effect immediately, without restarting the app.
export function makeLang(lang, nativeRTL) {
  const rtl = lang !== 'en';
  return {
    lang,
    rtl,
    days: DAYS[lang],
    rowDir: rtl === nativeRTL ? 'row' : 'row-reverse',
    align: rtl ? 'right' : 'left',
    writingDirection: rtl ? 'rtl' : 'ltr',
    tr: (text, vars) => translate(lang, text, vars),
  };
}

export const LangContext = createContext(makeLang('he', false));
export const useLang = () => useContext(LangContext);
