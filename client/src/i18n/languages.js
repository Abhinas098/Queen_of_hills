// Languages the app can show. English is the source language: its text is the dictionary key,
// so it needs no file, and any text missing from a dictionary falls back to English.
export const LANGUAGES = [
  { code: 'en', label: 'English', native: 'English', short: 'EN' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी', short: 'हि' },
  { code: 'bn', label: 'Bengali', native: 'বাংলা', short: 'বা' }
];

export const DEFAULT_LANGUAGE = 'en';
export const LANGUAGE_STORAGE_KEY = 'serveops_language';

export const isSupportedLanguage = (code) => LANGUAGES.some((l) => l.code === code);
