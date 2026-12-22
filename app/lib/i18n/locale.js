export const SUPPORTED_LANGUAGES = ["ka", "en", "ru", "tr", "ar"];

export function isRtlLanguage(lang = "ka") {
  return lang === "ar";
}
