import PropTypes from 'prop-types';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { LANGUAGES } from './languages';
import { getStoredLanguage, setLanguage as applyLanguage, t as translateText } from './translate';
import { retranslateAll, startDomTranslator } from './domTranslator';

const LanguageContext = createContext({ language: 'en', languages: LANGUAGES, setLanguage: () => {}, t: (s) => s });

/**
 * Loads the saved language before the app renders (so there is no English flash), starts the
 * page translator, and re-runs it when the language changes. Wrap the whole app in it once.
 */
export function LanguageProvider({ children }) {
  const [language, setLang] = useState(null);

  useEffect(() => {
    let alive = true;
    applyLanguage(getStoredLanguage()).then((lang) => {
      if (!alive) return;
      setLang(lang);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Start after the first real render so document.body holds the app.
  useEffect(() => {
    if (!language) return;
    startDomTranslator();
  }, [language]);

  const setLanguage = useCallback(async (code) => {
    const lang = await applyLanguage(code);
    setLang(lang);
    retranslateAll();
  }, []);

  // `t` changes identity with the language so components using it re-render.
  const value = useMemo(
    () => ({ language: language || 'en', languages: LANGUAGES, setLanguage, t: (text, vars) => translateText(text, vars) }),
    [language, setLanguage]
  );

  if (!language) return null;
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

LanguageProvider.propTypes = { children: PropTypes.node };

/** { language, languages, setLanguage, t } */
export const useLanguage = () => useContext(LanguageContext);
