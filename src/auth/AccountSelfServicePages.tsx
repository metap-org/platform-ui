import { useEffect, useState } from "react";
import { Alert, Button, buttonVariants, Input, Spinner } from "@metap/ui";
import { useTranslation } from "react-i18next";
import { formatDateTime } from "../lib/dates";
import { ApiError } from "../api/client";
import { useNavigationAdapter } from "../navigation/NavigationContext";
import { GoTo } from "../accounts/GoTo";
import { startWith, useSignInWays } from "../accounts/accountsApi";
import { useAuth } from "./AuthContext";
import { AuthPanel, PasswordInput } from "./AuthLayout";
import { mayFocusFirst } from "./formHelpers";
import {
  acceptInvitation,
  cancelWorkspaceDeletion,
  lookupInvitation,
  readTokenFromUrl,
  requestPasswordReset,
  resetPassword,
  stripTokenFromUrl,
  tenantLabel,
  type InvitationInfo,
} from "./accountApi";

/** The public account pages (roadmap 113 P2): accepting an invitation, asking for a reset link,
 *  setting a new password from it, and stopping the deletion of a workspace. Each reads its `?token=` once and drops it from the URL. Mount
 *  them on routes outside the signed-in shell: `/accept-invite`, `/forgot-password`,
 *  `/reset-password`, `/cancel-deletion` (the paths the emails link to). */

const ERROR_KEYS: Record<string, string> = {
  invitation_invalid: "account.error_invitation_invalid",
  invitation_needs_sign_in: "account.error_invitation_needs_sign_in",
  sso_required: "account.error_sso_required",
  reset_token_invalid: "account.error_reset_token_invalid",
  invalid_credentials: "account.error_wrong_current_password",
  account_locked: "login.accountLocked",
  account_disabled: "login.accountDisabled",
  no_tenant_access: "login.noTenantAccess",
  too_many_requests: "login.tooManyRequests",
};

function useErrorText() {
  const { t } = useTranslation();
  return (err: unknown) => {
    if (err instanceof ApiError) {
      const key = ERROR_KEYS[err.code];
      return key ? t(key) : err.message;
    }
    return t("common.somethingWentWrong");
  };
}

function useUrlToken() {
  const [token] = useState(readTokenFromUrl);
  useEffect(() => stripTokenFromUrl(), []);
  return token;
}

function BackToLogin() {
  const { t } = useTranslation();
  const nav = useNavigationAdapter();
  return (
    <nav.Link to="/login" className="text-sm text-primary hover:underline">
      {t("account.backToLogin")}
    </nav.Link>
  );
}

export function AcceptInvitePage({
  signingUp = false,
}: {
  /** The link comes from `SignUpPage`: it opens an account and joins nothing. */
  signingUp?: boolean;
} = {}) {
  const { t } = useTranslation();
  const { markAuthenticated, accountsUrl } = useAuth();
  const ways = useSignInWays();
  const nav = useNavigationAdapter();
  const describe = useErrorText();
  const token = useUrlToken();
  const [info, setInfo] = useState<InvitationInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(
    token ? null : t("account.error_invitation_invalid"),
  );
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) return;
    lookupInvitation(token)
      .then((data) => {
        setInfo(data);
        setDisplayName(data.displayName);
      })
      .catch((err) => setLoadError(describe(err)));
    // describe is stable in behaviour; the lookup runs once per token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (loadError) {
    return (
      <AuthPanel title={t(signingUp ? "accounts.linkFailed" : "account.acceptFailedTitle")}>
        <Alert variant="destructive">{signingUp ? t("accounts.linkOld") : loadError}</Alert>
        {signingUp ? (
          <nav.Link to="/signup" className={buttonVariants()}>
            {t("account.resetNewLink")}
          </nav.Link>
        ) : null}
        <BackToLogin />
      </AuthPanel>
    );
  }
  if (!info || (accountsUrl && ways.isLoading)) {
    return (
      <AuthPanel title={t(signingUp ? "accounts.signUp" : "account.acceptLoading")}>
        <Spinner />
      </AuthPanel>
    );
  }

  const tenant = tenantLabel({ tenantId: info.tenantId, name: info.tenantName }, (id) =>
    t("shell.unnamedTenant", { id }),
  );
  const setsPassword = info.passwordMode === "set";
  const mismatch = setsPassword && confirm.length > 0 && confirm !== password;
  const tooShort =
    setsPassword && password.length > 0 && [...password].length < info.minPasswordLength;

  async function handleAccept() {
    setError(null);
    setSubmitting(true);
    try {
      await acceptInvitation(token, password, displayName.trim() || undefined);
      await markAuthenticated();
      nav.navigate(nav.toHome());
    } catch (err) {
      setError(describe(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthPanel
      title={signingUp ? t("accounts.finishTitle") : t("account.acceptTitle", { tenant })}
      hint={signingUp ? info.email : t("account.acceptIntro", { tenant, email: info.email })}
    >
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {accountsUrl && ways.data?.password === false ? (
        <>
          <a href={startWith("accounts")} className={buttonVariants()}>
            {t("accounts.signInAndJoin")}
          </a>
          <p className="text-sm text-muted-foreground">
            {t("accounts.joinNeedsAccount", { email: info.email })}{" "}
            <a
              href={`${accountsUrl}/signup?email=${encodeURIComponent(info.email)}`}
              className="text-primary hover:underline"
            >
              {t("accounts.signUp")}
            </a>
          </p>
        </>
      ) : info.passwordMode === "provider" ? (
        <Alert>{t("account.error_invitation_needs_sign_in")}</Alert>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleAccept();
          }}
        >
          <Input
            label={signingUp ? t("accounts.yourName") : t("admin.users.displayName")}
            autoComplete="name"
            value={displayName}
            onChange={(event) => setDisplayName(event.currentTarget.value)}
          />
          <PasswordInput
            label={
              setsPassword
                ? t(signingUp ? "login.password" : "account.newPassword")
                : t("account.currentPassword")
            }
            autoComplete={setsPassword ? "new-password" : "current-password"}
            helperText={
              setsPassword
                ? t("account.passwordPolicy", { count: info.minPasswordLength })
                : t("account.confirmExistingHint")
            }
            error={
              tooShort ? t("account.passwordPolicy", { count: info.minPasswordLength }) : undefined
            }
            value={password}
            onChange={(event) => setPassword(event.currentTarget.value)}
          />
          {setsPassword ? (
            <PasswordInput
              label={t("account.confirmPassword")}
              autoComplete="new-password"
              error={mismatch ? t("account.passwordMismatch") : undefined}
              value={confirm}
              onChange={(event) => setConfirm(event.currentTarget.value)}
            />
          ) : null}
          <Button
            loading={submitting}
            disabled={password.length === 0 || tooShort || (setsPassword && confirm !== password)}
            type="submit"
          >
            {signingUp ? t("accounts.finishSubmit") : t("account.acceptSubmit", { tenant })}
          </Button>
          <p className="text-xs text-muted-foreground">
            {t("account.expiresAt", { when: formatDateTime(info.expiresAt) })}
          </p>
        </form>
      )}
    </AuthPanel>
  );
}

export function ForgotPasswordPage() {
  const { accountsUrl } = useAuth();
  const { data: ways } = useSignInWays();
  const { t } = useTranslation();
  const describe = useErrorText();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    setError(null);
    setSubmitting(true);
    try {
      await requestPasswordReset(email.trim());
      setSent(true);
    } catch (err) {
      setError(describe(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (accountsUrl && ways?.password === false)
    return <GoTo url={`${accountsUrl}/forgot-password`} />;
  if (sent) {
    return (
      <AuthPanel
        title={t("account.forgotSentTitle")}
        hint={t("account.forgotSent", { email: email.trim() })}
      >
        <Button variant="outline" onClick={() => setSent(false)}>
          {t("account.forgotAgain")}
        </Button>
        <BackToLogin />
      </AuthPanel>
    );
  }
  return (
    <AuthPanel title={t("account.forgotTitle")} hint={t("account.forgotIntro")}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit();
        }}
      >
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        <Input
          label={t("login.email")}
          type="email"
          autoComplete="email"
          autoFocus={mayFocusFirst()}
          value={email}
          onChange={(event) => setEmail(event.currentTarget.value)}
        />
        <Button type="submit" loading={submitting} disabled={!email.trim()}>
          {t("account.forgotSubmit")}
        </Button>
      </form>
      <BackToLogin />
    </AuthPanel>
  );
}

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const nav = useNavigationAdapter();
  const token = useUrlToken();
  // A link that does not work any more leads nowhere but to a new one.
  const [dead, setDead] = useState(!token);
  const describe = useErrorText();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(
    token ? null : t("account.error_reset_token_invalid"),
  );
  const [submitting, setSubmitting] = useState(false);
  const mismatch = confirm.length > 0 && confirm !== password;

  async function handleSubmit() {
    setError(null);
    setSubmitting(true);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setDead(err instanceof ApiError && err.code === "reset_token_invalid");
      setError(describe(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <AuthPanel title={t("account.resetDoneTitle")} hint={t("account.resetDone")}>
        <nav.Link to="/login" className={buttonVariants()}>
          {t("login.submit")}
        </nav.Link>
      </AuthPanel>
    );
  }
  return (
    <AuthPanel title={t("account.resetTitle")}>
      {dead ? (
        <>
          <Alert variant="destructive">{error}</Alert>
          <nav.Link to="/forgot-password" className={buttonVariants()}>
            {t("account.resetNewLink")}
          </nav.Link>
        </>
      ) : (
        <>
          {error ? <Alert variant="destructive">{error}</Alert> : null}
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSubmit();
            }}
          >
            <PasswordInput
              label={t("account.newPassword")}
              autoComplete="new-password"
              autoFocus={mayFocusFirst()}
              helperText={t("account.resetPolicyHint")}
              value={password}
              onChange={(event) => setPassword(event.currentTarget.value)}
            />
            <PasswordInput
              label={t("account.confirmPassword")}
              autoComplete="new-password"
              error={mismatch ? t("account.passwordMismatch") : undefined}
              value={confirm}
              onChange={(event) => setConfirm(event.currentTarget.value)}
            />
            <Button
              loading={submitting}
              disabled={password.length === 0 || confirm !== password}
              type="submit"
            >
              {t("account.resetSubmit")}
            </Button>
          </form>
        </>
      )}
      <BackToLogin />
    </AuthPanel>
  );
}

/** Asks first: some mail programs open the links of an email by themselves. */
export function CancelDeletionPage() {
  const { t } = useTranslation();
  const token = useUrlToken();
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(
    token ? null : t("account.error_cancel_deletion_invalid"),
  );
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    setError(null);
    setSubmitting(true);
    try {
      await cancelWorkspaceDeletion(token);
      setDone(true);
    } catch (err) {
      const invalid = err instanceof ApiError && err.status === 400;
      setError(t(invalid ? "account.error_cancel_deletion_invalid" : "common.somethingWentWrong"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthPanel title={t("account.cancelDeletionTitle")}>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {done ? (
        <Alert>{t("account.cancelDeletionDone")}</Alert>
      ) : token ? (
        <>
          <p className="text-sm text-muted-foreground">{t("account.cancelDeletionIntro")}</p>
          <Button loading={submitting} onClick={() => void handleSubmit()}>
            {t("account.cancelDeletionSubmit")}
          </Button>
        </>
      ) : null}
      <BackToLogin />
    </AuthPanel>
  );
}
