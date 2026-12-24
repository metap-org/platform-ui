import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { DEFAULT_LOCALE, resources, SUPPORTED_LOCALES } from "./resources";

// A dedicated instance (not the `i18next` default-export singleton) so a host app embedding
// `platform-ui` alongside its own i18next setup can't collide with it.
export const i18n = i18next.createInstance();

// What the browser asks for, until a signed-in user's own preference is known: "vi-VN" is "vi".
function browserLocale(): string {
  const wanted = typeof navigator === "undefined" ? [] : (navigator.languages ?? []);
  const supported: readonly string[] = SUPPORTED_LOCALES;
  for (const tag of wanted) {
    const language = tag.toLowerCase().split("-")[0]!;
    if (supported.includes(language)) return language;
  }
  return DEFAULT_LOCALE;
}

// Tells screen readers and translators what the page is written in.
i18n.on("languageChanged", (language) => {
  if (typeof document !== "undefined") document.documentElement.lang = language;
});

void i18n.use(initReactI18next).init({
  resources,
  lng: browserLocale(),
  fallbackLng: DEFAULT_LOCALE,
  // "translation" (i18next's built-in default namespace) — see resources.ts's top comment
  // for why `common`/`form`/etc. must NOT be namespaces themselves.
  interpolation: { escapeValue: false }, // React already escapes.
});

export default i18n;
