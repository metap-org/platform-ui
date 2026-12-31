import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Alert, Button, buttonVariants, Input } from "@metap/ui";
import { useTranslation } from "react-i18next";
import { apiFetch, ApiError } from "../api/client";
import { useNavigationAdapter } from "../navigation/NavigationContext";
import { GoTo, Waiting } from "../accounts/GoTo";
import { Or } from "../accounts/Or";
import { GoogleButton } from "../accounts/GoogleButton";
import { describeSignInProblem, startWith, useSignInWays } from "../accounts/accountsApi";
import { useAuth } from "./AuthContext";
import { AuthPanel, PasswordInput } from "./AuthLayout";
import { mayFocusFirst, useFieldErrors } from "./formHelpers";
import { MfaCodeInput, MfaEnrollmentFlow, RecoveryCodesPanel } from "./MfaEnrollment";
import {
  beginRequiredMfaSetup,
  confirmRequiredMfaSetup,
  describeMfaError,
  discoverSso,
  loginWithMfaCode,
  loginWithPasskey,
  loginWithSecurityKey,
  registerRequiredSecurityKey,
  type MfaMethod,
} from "./securityApi";
import {
  isConditionalMediationAvailable,
  isWebAuthnCancelled,
  isWebAuthnSupported,
} from "./webauthnBrowser";

type ProvidersResponse = { data: { providers: string[] } };

/** `POST /auth/login`'s body: a session (token); or, with no session yet, a second step: a code
 *  (`mfaRequired`) or enrolling an authenticator the tenant requires (`mfaSetupRequired`), both
 *  continued with `mfaToken`. */
type LoginResponse = {
  data: {
    token?: string;
    tenantId?: string;
    mfaRequired?: boolean;
    mfaSetupRequired?: boolean;
    mfaToken?: string;
    /** With `mfaRequired`: how the step can be answered. Absent from an older server. */
    mfaMethods?: MfaMethod[];
  };
};

/** The step a password sign-in stopped at: answer with a code or key, or enrol a second factor. */
type SecondStep =
  { kind: "code"; mfaToken: string; methods: MfaMethod[] } | { kind: "setup"; mfaToken: string };

const LOGIN_ERROR_KEYS: Record<string, string> = {
  invalid_credentials: "login.invalidCredentials",
  account_locked: "login.accountLocked",
  account_disabled: "login.accountDisabled",
  no_tenant_access: "login.noTenantAccess",
  sso_required: "login.ssoRequired",
  too_many_requests: "login.tooManyRequests",
};

type LoginFormProps = {
  /**
   * Optional — most callers (`apps/crm-fe`, `apps/jira-fe` today) omit it and rely on
   * `POST /auth/login`'s global-by-email fallback, unchanged. Pass it once a caller actually
   * has a tenant to log into (e.g. after a tenant-picker step) to also enable the SSO button
   * below, which needs a `tenantId` to know which IdP to redirect to
   * (`GET /auth/oidc/{tenantId}/login`) — there is no tenant-picker UI in this package itself.
   */
  tenantId?: string;
  /** What one signs in to, such as the address of the workspace. */
  hint?: ReactNode;
  /** A path to go to after a sign-in that leaves this page, such as with Google. */
  next?: string;
  /** Offer "Continue with SSO". An accounts service has no company sign-in, its workspaces do. */
  companySignIn?: boolean;
};

/** What a sign-in through a provider brought back to this page: `?error=`, or in the fragment the second
 *  step, whose token must not get into a log. */
function readReturn(): { problem: string | null; step: SecondStep | null } {
  const problem = new URLSearchParams(window.location.search).get("error");
  const step = new URLSearchParams(window.location.hash.slice(1));
  const mfaToken = step.get("mfa");
  if (mfaToken) {
    const methods = (step.get("methods") ?? "").split(",").filter(Boolean) as MfaMethod[];
    return { problem, step: { kind: "code", mfaToken, methods } };
  }
  const setup = step.get("setup");
  return { problem, step: setup ? { kind: "setup", mfaToken: setup } : null };
}

export function LoginForm({
  tenantId,
  hint,
  next = "/",
  companySignIn = true,
}: LoginFormProps = {}) {
  const { t } = useTranslation();
  const { markAuthenticated, accountsUrl } = useAuth();
  const ways = useSignInWays();
  const [returned] = useState(readReturn);
  const navAdapter = useNavigationAdapter();
  const { errors, formProps } = useFieldErrors();
  const emailField = useRef<HTMLInputElement>(null);
  const passwordField = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(
    returned.problem ? describeSignInProblem(returned.problem, t) : null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [oidcEnabled, setOidcEnabled] = useState(false);
  const [secondStep, setSecondStep] = useState<SecondStep | null>(returned.step);
  const [code, setCode] = useState("");
  const [useRecovery, setUseRecovery] = useState(
    returned.step?.kind === "code" && !returned.step.methods.includes("totp"),
  );
  // The required enrolment: an authenticator app or a security key, and the recovery codes a key brings.
  const [setupChoice, setSetupChoice] = useState<"app" | "key" | null>(null);
  const [setupCodes, setSetupCodes] = useState<string[] | null>(null);
  // Bumped to arm the passkey autofill again after an attempt of the button ended without a sign-in.
  const [autofillRound, setAutofillRound] = useState(0);
  // The pending autofill (conditional) request, so the passkey button can cancel it first: the
  // browser allows one WebAuthn request at a time ("A request is already pending").
  const autofillAbort = useRef<AbortController | null>(null);
  // Where single sign-on starts for the email typed, once looked up (a tenant that enforces SSO
  // refuses the password, and the person needs a way on).
  const [ssoStartUrl, setSsoStartUrl] = useState<string | null>(null);

  // The fragment has the token of the second step, so it does not stay in the address.
  useEffect(() => {
    if (!returned.step) return;
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + window.location.search,
    );
  }, [returned]);
  // Until it is known whether this address has passwords, a workspace shows nothing to type one into.
  const elsewhere = ways.data ? !ways.data.password : accountsUrl !== undefined;

  async function finishSignIn() {
    // Awaited (2026-09-04, `markAuthenticated`'s own doc comment on the `AuthContext` interface)
    // — by the time this resolves, `status` has already settled to "authenticated", so the
    // destination route's `RequireAuth` can't read a stale "anonymous" and bounce back here.
    await markAuthenticated();
    navAdapter.navigate(navAdapter.toHome());
  }

  function backToCredentials(message: string | null = null) {
    setSecondStep(null);
    setCode("");
    setUseRecovery(false);
    setSetupChoice(null);
    setSetupCodes(null);
    setError(message);
  }

  async function lookUpSso(): Promise<string | null> {
    try {
      const found = await discoverSso(email);
      const url = found.ssoAvailable && found.startUrl ? found.startUrl : null;
      setSsoStartUrl(url);
      return url;
    } catch {
      setSsoStartUrl(null);
      return null;
    }
  }

  async function handleSsoClick() {
    if (!email.includes("@")) {
      setError(t("login.ssoNeedsEmail"));
      emailField.current?.focus();
      return;
    }
    setError(null);
    setSubmitting(true);
    const url = await lookUpSso();
    setSubmitting(false);
    if (url) {
      window.location.assign(url);
    } else {
      setError(t("login.ssoNotAvailable"));
    }
  }

  async function handleCode() {
    if (!secondStep) return;
    setError(null);
    setSubmitting(true);
    try {
      await loginWithMfaCode(secondStep.mfaToken, code);
      await finishSignIn();
    } catch (err) {
      if (err instanceof ApiError && err.code === "mfa_challenge") {
        backToCredentials(t("security.challengeExpired"));
      } else {
        setError(describeMfaError(err, t));
        setCode("");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSecurityKey() {
    if (secondStep?.kind !== "code") return;
    setError(null);
    setSubmitting(true);
    try {
      await loginWithSecurityKey(secondStep.mfaToken);
      await finishSignIn();
    } catch (err) {
      if (err instanceof ApiError && err.code === "mfa_challenge") {
        backToCredentials(t("security.challengeExpired"));
      } else if (!isWebAuthnCancelled(err)) {
        setError(describeMfaError(err, t));
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePasskey() {
    setError(null);
    autofillAbort.current?.abort();
    setSubmitting(true);
    try {
      await loginWithPasskey({ tenantId });
      await finishSignIn();
    } catch (err) {
      if (!isWebAuthnCancelled(err)) setError(describeMfaError(err, t));
      setAutofillRound((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleKeySetup() {
    if (secondStep?.kind !== "setup") return;
    setError(null);
    setSubmitting(true);
    try {
      setSetupCodes(await registerRequiredSecurityKey(secondStep.mfaToken));
    } catch (err) {
      if (err instanceof ApiError && err.code === "mfa_challenge") {
        backToCredentials(t("security.challengeExpired"));
      } else if (!isWebAuthnCancelled(err)) {
        setError(describeMfaError(err, t));
      }
    } finally {
      setSubmitting(false);
    }
  }

  // Passkeys in the email field's autofill: while the credentials screen is up, ask the browser to
  // offer them. A pending request is cancelled when the screen changes or the person clicks the
  // passkey button (one WebAuthn request at a time). A ceremony that expired while the page sat
  // idle is started again, a few times at most.
  useEffect(() => {
    if (secondStep || elsewhere) return;
    let live = true;
    const controller = new AbortController();
    autofillAbort.current = controller;
    void (async () => {
      if (!(await isConditionalMediationAvailable())) return;
      for (let attempt = 0; live && attempt < 3; attempt += 1) {
        let picked = false;
        try {
          await loginWithPasskey({
            tenantId,
            mediation: "conditional",
            signal: controller.signal,
            onPicked: () => {
              picked = true;
            },
          });
          if (live) await finishSignIn();
          return;
        } catch (err) {
          if (!live || isWebAuthnCancelled(err)) return;
          if (err instanceof ApiError && err.code === "webauthn_invalid") continue;
          // The person asked for nothing yet: passkeys may be off here. The button says why.
          if (!picked) return;
          setError(describeMfaError(err, t));
          return;
        }
      }
    })();
    return () => {
      live = false;
      controller.abort();
      if (autofillAbort.current === controller) autofillAbort.current = null;
    };
    // `finishSignIn` and `t` are recreated on every render; the arming depends on these only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, secondStep, autofillRound, elsewhere]);

  useEffect(() => {
    if (!tenantId) return;
    apiFetch<ProvidersResponse>(`/auth/providers?tenantId=${encodeURIComponent(tenantId)}`)
      .then((response) => setOidcEnabled(response.data.providers.includes("oidc")))
      .catch(() => setOidcEnabled(false));
  }, [tenantId]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      // `POST /auth/login` sets the session cookie itself (`Set-Cookie`, `HttpOnly`) — this
      // response's own JSON body still carries a bearer token for non-browser callers, but this
      // form has nothing to do with it now that the cookie is what makes every later request
      // authenticated.
      const response = await apiFetch<LoginResponse>("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
          ...(tenantId ? { tenantId } : {}),
        }),
      });
      if (response.data.mfaToken && (response.data.mfaRequired || response.data.mfaSetupRequired)) {
        if (response.data.mfaRequired) {
          // A server older than metap 1.1 sends no list: an app or a recovery code.
          const methods = response.data.mfaMethods ?? ["totp", "recovery"];
          setSecondStep({ kind: "code", mfaToken: response.data.mfaToken, methods });
          // Someone with only a key (no app) has the recovery code as their one code to type.
          setUseRecovery(!methods.includes("totp"));
        } else {
          setSecondStep({ kind: "setup", mfaToken: response.data.mfaToken });
        }
        return;
      }
      await finishSignIn();
    } catch (err) {
      if (err instanceof ApiError && err.code === "sso_required") {
        void lookUpSso();
      }
      const key = err instanceof ApiError ? LOGIN_ERROR_KEYS[err.code] : undefined;
      // The password is what is wrong most often: the next try starts with it.
      if (err instanceof ApiError && err.code === "invalid_credentials") {
        passwordField.current?.select();
      }
      if (key) {
        setError(t(key));
      } else {
        setError(err instanceof ApiError ? err.message : t("common.somethingWentWrong"));
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (secondStep?.kind === "setup") {
    const { mfaToken } = secondStep;
    if (setupCodes) {
      return (
        <AuthPanel title={t("login.mfaSetupTitle")}>
          <RecoveryCodesPanel
            codes={setupCodes}
            onDone={() => void finishSignIn()}
            doneLabel={t("login.continue")}
          />
        </AuthPanel>
      );
    }
    // A security key is offered next to the authenticator app where the browser can use one.
    const choosing = setupChoice === null && isWebAuthnSupported();
    return (
      <AuthPanel title={t("login.mfaSetupTitle")} hint={t("login.mfaSetupHint")}>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {choosing ? (
          <div className="flex flex-col gap-3">
            <Button onClick={() => setSetupChoice("app")}>{t("login.setupWithApp")}</Button>
            <Button variant="outline" onClick={() => setSetupChoice("key")}>
              {t("login.setupWithKey")}
            </Button>
            <Button variant="ghost" onClick={() => backToCredentials()}>
              {t("login.back")}
            </Button>
          </div>
        ) : setupChoice === "key" ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">{t("login.setupKeyHint")}</p>
            <Button onClick={() => void handleKeySetup()} loading={submitting}>
              {t("login.setupKeyButton")}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setSetupChoice(null);
                setError(null);
              }}
            >
              {t("login.back")}
            </Button>
          </div>
        ) : (
          <MfaEnrollmentFlow
            begin={() => beginRequiredMfaSetup(mfaToken)}
            confirm={(value) => confirmRequiredMfaSetup(mfaToken, value)}
            onDone={() => void finishSignIn()}
            onCancel={() => (isWebAuthnSupported() ? setSetupChoice(null) : backToCredentials())}
            doneLabel={t("login.continue")}
          />
        )}
      </AuthPanel>
    );
  }

  if (secondStep?.kind === "code") {
    const hasTotp = secondStep.methods.includes("totp");
    const hasKey = secondStep.methods.includes("webauthn") && isWebAuthnSupported();
    return (
      <AuthPanel
        title={t("login.mfaTitle")}
        hint={
          hasKey
            ? t("login.mfaKeyHint")
            : useRecovery
              ? t("login.mfaRecoveryHint")
              : t("login.mfaHint")
        }
      >
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {hasKey ? (
          <>
            <Button onClick={() => void handleSecurityKey()} loading={submitting}>
              {t("login.useSecurityKey")}
            </Button>
            <p className="text-center text-xs text-muted-foreground">{t("login.orUseCode")}</p>
          </>
        ) : null}
        <MfaCodeInput
          key={useRecovery ? "recovery" : "totp"}
          autoFocus
          recovery={useRecovery}
          label={useRecovery ? t("security.recoveryCodeLabel") : t("security.codeLabel")}
          value={code}
          onChange={setCode}
          onSubmit={() => void handleCode()}
        />
        <Button onClick={() => void handleCode()} disabled={!code.trim()} loading={submitting}>
          {t("login.verify")}
        </Button>
        {hasTotp ? (
          <Button
            variant="ghost"
            size="sm"
            className="self-center text-primary"
            onClick={() => {
              setUseRecovery((v) => !v);
              setCode("");
              setError(null);
            }}
          >
            {useRecovery ? t("login.useAuthenticator") : t("login.useRecoveryCode")}
          </Button>
        ) : null}
        <Button variant="ghost" onClick={() => backToCredentials()}>
          {t("login.back")}
        </Button>
      </AuthPanel>
    );
  }

  if (elsewhere) {
    const start = startWith("accounts", next);
    if (!ways.data && !ways.error) return <Waiting />;
    // With a problem one stays, or the browser would go round in circles.
    if (!ways.error && !error) return <GoTo url={start} />;
    return (
      <AuthPanel title={t("login.title")} hint={hint}>
        <Alert variant="destructive">{error ?? t("common.somethingWentWrong")}</Alert>
        <a href={start} className={buttonVariants()}>
          {t("accounts.tryAgain")}
        </a>
        {accountsUrl ? (
          <a
            href={`${accountsUrl}/${returned.problem === "second_factor_needed" ? "account/security" : "?choose=1"}`}
            className={buttonVariants({ variant: "outline" })}
          >
            {t(
              returned.problem === "second_factor_needed"
                ? "shell.accountSecurity"
                : "accounts.otherWorkspaceOrAccount",
            )}
          </a>
        ) : null}
      </AuthPanel>
    );
  }

  const accountsToo = ways.data?.providers.includes("accounts") ?? false;
  const google = ways.data?.providers.includes("google") ?? false;
  return (
    <AuthPanel title={t("login.title")} hint={hint}>
      {error ? (
        <Alert variant="destructive">
          {error}
          {ssoStartUrl ? (
            <div className="mt-2">
              <a href={ssoStartUrl} className={buttonVariants({ variant: "outline", size: "sm" })}>
                {t("login.ssoButton")}
              </a>
            </div>
          ) : null}
        </Alert>
      ) : null}
      {accountsToo ? (
        <a href={startWith("accounts", next)} className={buttonVariants()}>
          {t("accounts.continueWithAccount")}
        </a>
      ) : null}
      <GoogleButton next={next} />
      {accountsToo || google ? <Or /> : null}
      <form
        {...formProps}
        onSubmit={(event) => void handleSubmit(event)}
        className="flex flex-col gap-4"
      >
        <Input
          label={t("login.email")}
          type="email"
          name="email"
          ref={emailField}
          required
          autoFocus={mayFocusFirst()}
          error={errors.email}
          autoComplete="username webauthn"
          value={email}
          onChange={(event) => {
            setEmail(event.currentTarget.value);
            setSsoStartUrl(null);
          }}
        />
        <PasswordInput
          label={t("login.password")}
          name="password"
          ref={passwordField}
          required
          error={errors.password}
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.currentTarget.value)}
        />
        <Button type="submit" loading={submitting}>
          {t("login.submit")}
        </Button>
        <navAdapter.Link
          to="/forgot-password"
          className="self-start text-sm text-primary hover:underline"
        >
          {t("account.forgotLink")}
        </navAdapter.Link>
      </form>
      {!accountsToo && !google && (companySignIn || isWebAuthnSupported()) ? <Or /> : null}
      {isWebAuthnSupported() ? (
        <Button variant="outline" onClick={() => void handlePasskey()} disabled={submitting}>
          {t("login.passkeyButton")}
        </Button>
      ) : null}
      {oidcEnabled && tenantId ? (
        <a
          href={`/auth/oidc/${encodeURIComponent(tenantId)}/login`}
          className={buttonVariants({ variant: "outline" })}
        >
          {t("login.ssoButton")}
        </a>
      ) : !companySignIn ? null : (
        // Single sign-on found from the email's domain (roadmap 115 M7): no tenant needed up front.
        <Button variant="outline" disabled={submitting} onClick={() => void handleSsoClick()}>
          {t("login.ssoWithEmail")}
        </Button>
      )}
    </AuthPanel>
  );
}
