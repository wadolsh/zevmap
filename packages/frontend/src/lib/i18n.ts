import ko from './locales/ko.json';
import ja from './locales/ja.json';
import en from './locales/en.json';
import zh from './locales/zh.json';

export type Language = 'ja' | 'ko' | 'en' | 'zh';

const STORAGE_KEY = 'zevmap_lang';
const dictionaries: Record<Language, Record<string, string>> = { ja, ko, en, zh };

let currentLang: Language | null = null;

export function getLang(): Language {
  if (currentLang) return currentLang;
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
  if (saved === 'ja' || saved === 'ko' || saved === 'en' || saved === 'zh') {
    currentLang = saved;
    return currentLang;
  }
  if (typeof navigator !== 'undefined' && navigator.language) {
    const nav = navigator.language.toLowerCase();
    if (nav.startsWith('ja')) currentLang = 'ja';
    else if (nav.startsWith('ko')) currentLang = 'ja'; // 日本サービス標準として初期値は日本語（ヘッダーから切替可能）
    else if (nav.startsWith('en')) currentLang = 'en';
    else if (nav.startsWith('zh')) currentLang = 'zh';
    else currentLang = 'ja';
  } else {
    currentLang = 'ja';
  }
  return currentLang;
}

export function setLang(lang: string): void {
  const resolved: Language =
    lang === 'ja' || lang === 'ko' || lang === 'en' || lang === 'zh' ? lang : 'ja';
  currentLang = resolved;
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, resolved);
  }
  window.location.reload();
}

export function t(key: string, params: Record<string, string | number> = {}): string {
  const lang = getLang();
  const dict = dictionaries[lang] || dictionaries.ja;
  let text = dict[key] ?? dictionaries.ja[key] ?? key;
  for (const [k, v] of Object.entries(params)) {
    text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
  }
  return text;
}

export function pickText(ja?: string | null, ko?: string | null, en?: string | null): string {
  const lang = getLang();
  if (lang === 'ko') return ko || ja || en || '';
  if (lang === 'en') return en || ja || ko || '';
  return ja || en || ko || '';
}
