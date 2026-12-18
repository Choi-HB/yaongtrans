import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { en } from './i18n/en';
import { ja } from './i18n/ja';
import { zh } from './i18n/zh';

export type Language = 'ko' | 'en' | 'ja' | 'zh';

export interface LanguageOption {
  code: Language;
  /** Native name shown inside the language switcher itself. */
  label: string;
  htmlLang: string;
  ogLocale: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'ko', label: '한국어', htmlLang: 'ko', ogLocale: 'ko_KR' },
  { code: 'en', label: 'English', htmlLang: 'en', ogLocale: 'en_US' },
  { code: 'ja', label: '日本語', htmlLang: 'ja', ogLocale: 'ja_JP' },
  { code: 'zh', label: '简体中文', htmlLang: 'zh-CN', ogLocale: 'zh_CN' },
];

export const META: Record<Language, { title: string; description: string }> = {
  ko: {
    title: '야옹번역실 — 고양이 울음소리 감정 분석·통역 스튜디오',
    description:
      '고양이 울음소리를 녹음하면 음향 특징과 감정 신호를 분석해 상황 해석과 보호자 조언을 드립니다. 울음 DB, 감정 일지, 빈도 알림, 집사 커뮤니티까지 무료로 이용하세요.',
  },
  en: {
    title: 'Yaong Translator — Cat Meow Emotion Analyzer & Care Studio',
    description:
      'Record your cat’s meow and get an acoustic measurement, emotion signal estimate, situation interpretation and practical care advice. Free vocal database, mood journal, frequency alerts and community.',
  },
  ja: {
    title: 'ニャンコ翻訳室 — 猫の鳴き声 感情分析・ケアスタジオ',
    description:
      '猫の鳴き声を録音すると、音響特徴と感情シグナルを分析して状況の解釈と飼い主へのアドバイスをお届けします。鳴き声DB・感情日誌・頻度アラート・コミュニティを無料で。',
  },
  zh: {
    title: '喵呜翻译室 — 猫叫声情绪分析与护理工作室',
    description:
      '录下猫咪的叫声，即可分析声音特征与情绪信号，并给出情境解读和主人护理建议。免费使用猫叫数据库、情绪日记、频率提醒和铲屎官社区。',
  },
};

const DATE_LOCALES: Record<Language, string> = {
  ko: 'ko-KR',
  en: 'en-US',
  ja: 'ja-JP',
  zh: 'zh-CN',
};

const TRANSLATIONS: Record<Exclude<Language, 'ko'>, Record<string, string>> = {
  en,
  ja,
  zh,
};

const STORAGE_KEY = 'yaongtrans.lang';

export function normalizeLanguage(value: string | null | undefined): Language | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  if (v === 'ko' || v.startsWith('ko-')) return 'ko';
  if (v === 'en' || v.startsWith('en-')) return 'en';
  if (v === 'ja' || v.startsWith('ja-')) return 'ja';
  if (v === 'zh' || v.startsWith('zh-') || v === 'zh-cn' || v === 'zh_cn' || v === 'zh-hans') return 'zh';
  return null;
}

export function getInitialLanguage(): Language {
  if (typeof window === 'undefined') return 'ko';
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = normalizeLanguage(params.get('lang'));
    if (fromQuery) return fromQuery;
    const stored = normalizeLanguage(window.localStorage.getItem(STORAGE_KEY));
    if (stored) return stored;
  } catch {
    // ignore storage / URL access errors
  }
  return 'ko';
}

export function translate(
  lang: Language,
  key: string,
  params?: Record<string, string | number>
): string {
  let out = key;
  if (lang !== 'ko') {
    const dict = TRANSLATIONS[lang];
    const found = dict ? dict[key] : undefined;
    if (typeof found === 'string') out = found;
  }
  if (params) {
    for (const name of Object.keys(params)) {
      out = out.split(`{${name}}`).join(String(params[name]));
    }
  }
  return out;
}

export function localeForLanguage(lang: Language): string {
  return DATE_LOCALES[lang] ?? 'ko-KR';
}

function applyDocumentLanguage(lang: Language) {
  if (typeof document === 'undefined') return;
  const option = LANGUAGES.find((l) => l.code === lang) || LANGUAGES[0];
  const meta = META[lang] || META.ko;
  document.documentElement.lang = option.htmlLang;
  document.title = meta.title;
  const setMeta = (selector: string, attr: string, value: string) => {
    const el = document.querySelector(selector);
    if (el) el.setAttribute(attr, value);
  };
  setMeta('meta[name="description"]', 'content', meta.description);
  setMeta('meta[property="og:title"]', 'content', meta.title);
  setMeta('meta[property="og:description"]', 'content', meta.description);
  setMeta('meta[property="og:locale"]', 'content', option.ogLocale);
  setMeta('meta[name="twitter:title"]', 'content', meta.title);
  setMeta('meta[name="twitter:description"]', 'content', meta.description);
}

interface I18nContextValue {
  lang: Language;
  setLang: (next: Language) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'ko',
  setLang: () => undefined,
  t: (key, params) => translate('ko', key, params),
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(getInitialLanguage);

  useEffect(() => {
    applyDocumentLanguage(lang);
  }, [lang]);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLang: (next: Language) => {
        setLangState(next);
        try {
          window.localStorage.setItem(STORAGE_KEY, next);
        } catch {
          // ignore storage errors
        }
        try {
          const url = new URL(window.location.href);
          if (next === 'ko') {
            url.searchParams.delete('lang');
          } else {
            url.searchParams.set('lang', next);
          }
          window.history.replaceState(
            null,
            '',
            `${url.pathname}${url.search}${url.hash}`
          );
        } catch {
          // ignore history errors
        }
      },
      t: (key: string, params?: Record<string, string | number>) =>
        translate(lang, key, params),
    }),
    [lang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

/**
 * Renders a translated string where **double asterisks** mark bold text.
 * Lets one translated sentence keep natural word order even when the
 * original Korean sentence emphasized an inline fragment.
 */
export const RichText: React.FC<{ text: string; boldClassName?: string }> = ({
  text,
  boldClassName,
}) => {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return (
            <strong key={idx} className={boldClassName}>
              {part.slice(2, -2)}
            </strong>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
};
