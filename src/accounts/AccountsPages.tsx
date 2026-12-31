import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Badge,
  Alert,
  Button,
  buttonVariants,
  Input,
  SettingsRow,
  SettingsSection,
  Spinner,
} from "@metap/ui";
import { useTranslation } from "react-i18next";
import { ApiError } from "../api/client";
import { AccountSecurityPage } from "../auth/AccountSecurityPage";
import { useAuth } from "../auth/AuthContext";
import { AuthPanel } from "../auth/AuthLayout";
import { ChangePasswordDialog } from "../auth/ChangePasswordDialog";
import { mayFocusFirst, useFieldErrors } from "../auth/formHelpers";
import { useNavigationAdapter } from "../navigation/NavigationContext";
import { signUp, startWith, useMyAccount, useSignInWays } from "./accountsApi";
import { GoogleButton } from "./GoogleButton";
import { Or } from "./Or";

/** Asks for an address and mails a link, which opens `FinishSignUpPage`. `?email=` fills it in. */
export function SignUpPage() {
  const { t } = useTranslation();
  const { errors, formProps } = useFieldErrors();
  const [email, setEmail] = useState(
    () => new URLSearchParams(window.location.search).get("email") ?? "",
  );
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: ways } = useSignInWays();

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signUp(email.trim());
      setSent(true);
    } catch (failure) {
      setError(
        failure instanceof ApiError
          ? failure.status === 429
            ? t("login.tooManyRequests")
            : failure.message
          : t("common.somethingWentWrong"),
      );
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <AuthPanel
        title={t("account.forgotSentTitle")}
        hint={t("accounts.signUpSent", { email: email.trim() })}
      >
        <p className="text-sm text-muted-foreground">{t("accounts.signUpSentHelp")}</p>
        <Button variant="outline" onClick={() => setSent(false)}>
          {t("account.forgotAgain")}
        </Button>
      </AuthPanel>
    );
  }
  return (
    <AuthPanel title={t("accounts.signUp")} hint={t("accounts.signUpHint")}>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <GoogleButton />
      {ways?.providers.includes("google") ? <Or /> : null}
      <form {...formProps} onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        <Input
          label={t("login.email")}
          type="email"
          name="email"
          required
          autoFocus={mayFocusFirst()}
          autoComplete="email"
          error={errors.email}
          value={email}
          onChange={(event) => setEmail(event.currentTarget.value)}
        />
        <Button type="submit" loading={busy}>
          {t("accounts.signUpSubmit")}
        </Button>
      </form>
    </AuthPanel>
  );
}

/** Where a workspace sends a person who signed out: ends the session here too. */
export function SignedOutPage() {
  const { t } = useTranslation();
  const nav = useNavigationAdapter();
  const { status, logout } = useAuth();
  const asked = useRef(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (asked.current || status === "unknown") return;
    asked.current = true;
    void (status === "authenticated" ? logout() : Promise.resolve()).then(() => setDone(true));
  }, [status, logout]);
  if (!done) {
    return (
      <AuthPanel title={t("accounts.signingOut")}>
        <Spinner />
      </AuthPanel>
    );
  }
  return (
    <AuthPanel title={t("accounts.signedOut")} hint={t("accounts.signedOutHint")}>
      <nav.Link to={nav.toLogin()} className={buttonVariants()}>
        {t("login.submit")}
      </nav.Link>
    </AuthPanel>
  );
}

/** The account of a person at the accounts service: how they sign in, second factors and sessions. */
export function MyAccountPage() {
  const { t } = useTranslation();
  const { data: account } = useMyAccount();
  const { data: ways } = useSignInWays();
  const [changing, setChanging] = useState(false);
  const connected = account?.providers.includes("google");
  return (
    <AccountSecurityPage>
      <SettingsSection title={t("accounts.signingIn")} description={account?.email}>
        <SettingsRow label={t("login.password")} description={t("accounts.passwordHint")}>
          <Button size="sm" variant="outline" onClick={() => setChanging(true)}>
            {t("shell.changePassword")}
          </Button>
        </SettingsRow>
        {ways?.providers.includes("google") ? (
          <SettingsRow label="Google" description={t("accounts.googleHint")}>
            {connected ? (
              <Badge variant="success-soft">{t("accounts.connected")}</Badge>
            ) : (
              <a
                href={startWith("google", window.location.pathname, { link: true })}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                {t("accounts.connectGoogle")}
              </a>
            )}
          </SettingsRow>
        ) : null}
      </SettingsSection>
      <ChangePasswordDialog open={changing} onOpenChange={setChanging} />
    </AccountSecurityPage>
  );
}
