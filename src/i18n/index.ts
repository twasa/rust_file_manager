import { useAppStore } from "../store/useAppStore";
import { zhTW } from "./locales/zh-TW";
import { en } from "./locales/en";
import type { AppLanguage, SupportedLanguage, Translations } from "./types";

export * from "./types";

export const translations: Record<SupportedLanguage, Translations> = {
  "zh-TW": zhTW,
  en,
};

export function detectSystemLanguage(): SupportedLanguage {
  if (typeof navigator !== "undefined" && navigator.language) {
    const lang = navigator.language.toLowerCase();
    if (lang.startsWith("zh")) {
      return "zh-TW";
    }
  }
  return "en";
}

export function getEffectiveLanguage(langSetting: AppLanguage): SupportedLanguage {
  if (langSetting === "auto") {
    return detectSystemLanguage();
  }
  return langSetting;
}

export function formatI18n(
  template: string,
  params?: Record<string, string | number>
): string {
  if (!params) return template;
  return Object.entries(params).reduce((str, [key, value]) => {
    return str.replaceAll(`{${key}}`, String(value));
  }, template);
}

export function useTranslation() {
  const currentLanguageSetting = useAppStore((state) => state.language);
  const setLanguage = useAppStore((state) => state.setLanguage);

  const effectiveLanguage = getEffectiveLanguage(currentLanguageSetting);
  const t = translations[effectiveLanguage] || zhTW;

  return {
    t,
    currentLanguageSetting,
    effectiveLanguage,
    setLanguage,
    format: formatI18n,
  };
}
