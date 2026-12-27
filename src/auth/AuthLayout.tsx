import { IconButton, Input } from "@metap/ui";
import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LocaleSwitcher } from "../i18n/LocaleSwitcher";

type AuthLayoutProps = {
  /** Mark and name of the product. Shown above the form where `aside` has no room. */
  brand: ReactNode;
  /** What the product is, beside the form on a large screen. It fills its half and has its own background. */
  aside?: ReactNode;
  /** Ways out of this page, such as to the sign-up. Below the form. */
  links?: ReactNode;
  children: ReactNode;
};

/** The frame of all pages for people who are not signed in: signing in, signing up, a new password,
 *  an invitation. The form stands at the same place on each of them. */
export function AuthLayout({ brand, aside, links, children }: AuthLayoutProps) {
  return (
    <div
      className={`grid min-h-dvh bg-background ${aside ? "lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]" : ""}`}
    >
      {aside ? <aside className="hidden lg:block">{aside}</aside> : null}
      <div className="flex min-w-0 flex-col">
        <header className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6">
          <div className={aside ? "lg:invisible" : undefined}>{brand}</div>
          <div className="w-36">
            <LocaleSwitcher compact />
          </div>
        </header>
        {/* From the top and not in the middle, so nothing moves from one step to the next. */}
        <main className="flex flex-1 flex-col sm:pt-[7vh]">
          {children}
          {links ? (
            <div className="mx-auto flex w-full max-w-[26rem] flex-col gap-2 px-4 pb-8 text-sm text-muted-foreground">
              {links}
            </div>
          ) : null}
        </main>
      </div>
    </div>
  );
}

/** One step of such a page: a title, what it is about, and the form. */
export function AuthPanel({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  // The tab says which page it is, in front of the name of the product.
  useEffect(() => {
    const product = document.title;
    document.title = `${title} · ${product}`;
    return () => {
      document.title = product;
    };
  }, [title]);
  return (
    <div className="mx-auto w-full max-w-[26rem] px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
      {hint ? <p className="mt-1 text-sm text-muted-foreground">{hint}</p> : null}
      <div className="mt-6 flex flex-col gap-4">{children}</div>
    </div>
  );
}

/** A password that one can look at while typing it. */
export function PasswordInput(props: Omit<ComponentProps<typeof Input>, "type" | "endAdornment">) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  return (
    <Input
      {...props}
      type={shown ? "text" : "password"}
      autoCapitalize="none"
      spellCheck={false}
      endAdornment={
        <IconButton
          type="button"
          size="xs"
          variant="ghost"
          className="-mr-1.5"
          aria-label={t("login.showPassword")}
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
          icon={
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {shown ? <path d="m4 4 16 16" /> : null}
            </svg>
          }
        />
      }
    />
  );
}
