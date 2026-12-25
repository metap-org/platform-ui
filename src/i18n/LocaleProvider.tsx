import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider, useTranslation } from "react-i18next";
import { UiTextsProvider } from "@metap/ui";
import { apiFetch } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { i18n } from "./i18n";
import { SUPPORTED_LOCALES } from "./resources";

type LocaleContextValue = {
  locale: string;
  setLocale: (locale: string) => Promise<void>;
};

const LocaleContext = createContext<LocaleContextValue | undefined>(undefined);

function isSupportedLocale(value: string): value is (typeof SUPPORTED_LOCALES)[number] {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

// Must be nested inside `AuthProvider` — reads `status` to gate loading/persisting the caller's
// locale (`GET`/`PUT /preferences`) until a session (cookie-based since
// 2026-09-03) actually exists. Also wraps `I18nextProvider` so any consumer of `platform-ui` gets
// a working `useTranslation()` without wiring i18next itself.
export function LocaleProvider({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const [locale, setLocaleState] = useState<string>(i18n.language);

  useEffect(() => {
    if (status !== "authenticated") {
      return;
    }
    let cancelled = false;
    apiFetch<{ data: { locale: string; chosen?: boolean } }>("/preferences")
      .then((response) => {
        // Without a choice the server sends its default, and the browser knows better.
        if (response.data.chosen === false) return;
        if (!cancelled && isSupportedLocale(response.data.locale)) {
          setLocaleState(response.data.locale);
          void i18n.changeLanguage(response.data.locale);
        }
      })
      .catch(() => {
        // No preference saved yet, or the request failed — not user-facing, keep whatever
        // locale is already active.
      });
    return () => {
      cancelled = true;
    };
  }, [status]);

  const setLocale = useCallback(
    async (next: string) => {
      setLocaleState(next);
      await i18n.changeLanguage(next);
      if (status === "authenticated") {
        await apiFetch("/preferences", { method: "PUT", body: JSON.stringify({ locale: next }) });
      }
    },
    [status],
  );

  const value = useMemo(() => ({ locale, setLocale }), [locale, setLocale]);

  return (
    <I18nextProvider i18n={i18n}>
      <LocaleContext.Provider value={value}>
        <TranslatedUi>{children}</TranslatedUi>
      </LocaleContext.Provider>
    </I18nextProvider>
  );
}

/** The components of @metap/ui say a few things by themselves, such as the button that closes a dialog. */
function TranslatedUi({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const texts = useMemo(
    () => ({
      increase: t("common.increase"),
      decrease: t("common.decrease"),
      close: t("common.close"),
      previous: t("common.previous"),
      next: t("common.next"),
      previousPage: t("common.previousPage"),
      nextPage: t("common.nextPage"),
      loading: t("common.loading"),
    }),
    [t],
  );
  return <UiTextsProvider texts={texts}>{children}</UiTextsProvider>;
}

export function useLocale() {
  const context = useContext(LocaleContext);

  if (!context) {
    throw new Error("useLocale must be used within a LocaleProvider");
  }

  return context;
}
