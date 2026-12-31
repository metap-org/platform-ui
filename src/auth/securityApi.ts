import { useQueryClient } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import { ApiError, apiFetch } from "../api/client";
import { useApiQuery } from "../api/useApiQuery";
import {
  createCredential,
  getCredential,
  isWebAuthnAlreadyRegistered,
  isWebAuthnCancelled,
  WebAuthnUnsupportedError,
  type CredentialJSON,
  type CredentialOptionsJSON,
} from "./webauthnBrowser";

/**
 * Two-factor authentication and login sessions of the signed-in person (roadmap 115 M3/M4).
 * Signed-in calls are `/me/mfa*` and `/me/sessions*` on the token issuer; the steps of a sign-in
 * that is not finished yet are `/auth/login/mfa` and `/auth/mfa/setup*`, because they end by
 * setting the session cookie and there is no session to authenticate with yet.
 */

/** One security key or passkey of the signed-in person. The public key never reaches the client. */
export type SecurityKey = {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
  transports: string[];
  /** Can be synced to the person's cloud account (a passkey that moves between their devices). */
  backupEligible: boolean;
  /** Registered as a passkey: it can sign the person in with no password. */
  passkey: boolean;
};

/** `webauthn` lists the person's keys (empty when they have none); absent from a server older
 *  than metap 1.1, so read it as `status.webauthn ?? []`. */
export type MfaStatus = {
  enabled: boolean;
  /** An authenticator app is set up (`enabled` is also true with only security keys). Absent from a
   *  server older than metap 1.1, where `enabled` means exactly this. */
  totp?: boolean;
  recoveryCodesLeft: number;
  webauthn?: SecurityKey[];
};

/** The ways a second step can be answered, from a sign-in that answered `mfaRequired`. */
export type MfaMethod = "totp" | "webauthn" | "recovery";

/** How a session was opened; "" for a session from before it was recorded. */
export type SignInMethod =
  | "password"
  | "password_code"
  | "password_key"
  | "passkey"
  | "sso"
  | "invitation"
  | "account"
  | "account_again"
  | "";

/** What enrolling shows: the secret to type by hand, and the `otpauth://` link the QR encodes. */
export type MfaEnrollment = { secret: string; otpauthUri: string };

export type LoginSession = {
  id: string;
  /** The session this browser is using. */
  current: boolean;
  tenantId: string;
  tenantName: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  ip: string;
  userAgent: string;
  signInMethod?: SignInMethod;
};

const MFA_KEY = ["account", "mfaStatus"];
const SESSIONS_KEY = ["account", "sessions"];

export function useMfaStatus() {
  return useApiQuery<MfaStatus>(MFA_KEY, "/me/mfa");
}

export function useMySessions() {
  return useApiQuery<{ sessions: LoginSession[] }, LoginSession[]>(
    SESSIONS_KEY,
    "/me/sessions",
    (r) => r.sessions,
  );
}

/** Mutations of the signed-in person's own MFA and sessions; each refreshes what it changed.
 *  A wrong code rejects with `ApiError.code` `mfa_invalid_code`. */
export function useAccountSecurityActions() {
  const queryClient = useQueryClient();
  const refreshMfa = () => queryClient.invalidateQueries({ queryKey: MFA_KEY });
  const refreshSessions = () => queryClient.invalidateQueries({ queryKey: SESSIONS_KEY });

  const post = (body?: unknown): RequestInit => ({
    method: "POST",
    body: JSON.stringify(body ?? {}),
  });

  return {
    beginMfaEnrollment: () => apiFetch<MfaEnrollment>("/me/mfa/enrollment", post()),
    /** Turns MFA on; the recovery codes come back once, here. */
    async confirmMfaEnrollment(code: string): Promise<string[]> {
      const r = await apiFetch<{ codes?: string[] | null }>(
        "/me/mfa/enrollment/confirm",
        post({ code }),
      );
      void refreshMfa();
      return r.codes ?? [];
    },
    async disableMfa(code: string) {
      await apiFetch("/me/mfa/disable", post({ code }));
      void refreshMfa();
    },
    /** New recovery codes; the old ones stop working. */
    async regenerateRecoveryCodes(code: string): Promise<string[]> {
      const r = await apiFetch<{ codes: string[] }>("/me/mfa/recovery-codes", post({ code }));
      void refreshMfa();
      return r.codes;
    },
    /** Registers a security key or, with `passkey`, a passkey that can sign in with no password.
     *  Needs the current password, and a code (or a `confirmWithKey` token) when the person
     *  already has a second factor. The recovery codes come back once, when it is the first. */
    async registerKey(input: {
      name?: string;
      password: string;
      code?: string;
      passkey?: boolean;
    }): Promise<{ key: SecurityKey; recoveryCodes: string[] }> {
      const begun = await apiFetch<{ options: CredentialOptionsJSON }>(
        "/me/mfa/webauthn/registration",
        post(input.passkey ? { passkey: true } : undefined),
      );
      const credential = await createCredential(begun.options);
      const r = await apiFetch<{ key: SecurityKey; recoveryCodes?: string[] | null }>(
        "/me/mfa/webauthn/registration/confirm",
        post({
          name: input.name?.trim() ?? "",
          password: input.password,
          code: input.code?.trim() ?? "",
          credential,
        }),
      );
      void refreshMfa();
      return { key: r.key, recoveryCodes: r.recoveryCodes ?? [] };
    },
    async renameKey(id: string, name: string) {
      await apiFetch(`/me/mfa/webauthn/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
      void refreshMfa();
    },
    /** Removes a key; needs the password and, since the person has a second factor, a code or a
     *  `confirmWithKey` token. The last factor takes the recovery codes with it. */
    async removeKey(id: string, proof: { password: string; code?: string }) {
      await apiFetch(`/me/mfa/webauthn/${encodeURIComponent(id)}`, {
        method: "DELETE",
        body: JSON.stringify({ password: proof.password, code: proof.code?.trim() ?? "" }),
      });
      void refreshMfa();
    },
    /** Confirms a sensitive action with a key instead of a code: the returned `token` (one use,
     *  `expiresInSeconds` seconds) goes where a code is asked (`code`, `mfaCode`): turning two-step
     *  off, new recovery codes, adding or removing a key, deleting the workspace. */
    async confirmWithKey(): Promise<{ token: string; expiresInSeconds: number }> {
      const begun = await apiFetch<{ options: CredentialOptionsJSON }>(
        "/me/mfa/webauthn/assertion/options",
        post(),
      );
      const credential = await getCredential(begun.options);
      return apiFetch<{ token: string; expiresInSeconds: number }>(
        "/me/mfa/webauthn/assertion",
        post({ credential }),
      );
    },
    async revokeSession(id: string) {
      await apiFetch(`/me/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });
      void refreshSessions();
    },
    /** Signs out every session of the person but this one; resolves to how many ended. */
    async revokeOtherSessions(): Promise<number> {
      const r = await apiFetch<{ count: number }>("/me/sessions/revoke-others", post());
      void refreshSessions();
      return r.count;
    },
  };
}

// --- The second step of a sign-in (REST) ------------------------------------------------------

/** Posts the TOTP or recovery code of a sign-in that answered `mfaRequired`; sets the session
 *  cookie. Rejects with `ApiError.code` `mfa_invalid_code`, or `mfa_challenge` once the step has
 *  expired or run out of tries (start the sign-in again). */
export async function loginWithMfaCode(mfaToken: string, code: string) {
  await apiFetch("/auth/login/mfa", {
    method: "POST",
    body: JSON.stringify({ mfaToken, code: code.trim() }),
  });
}

/** Starts the enrolment a tenant forces on a sign-in that answered `mfaSetupRequired`. */
export async function beginRequiredMfaSetup(mfaToken: string): Promise<MfaEnrollment> {
  const r = await apiFetch<{ data: MfaEnrollment }>("/auth/mfa/setup", {
    method: "POST",
    body: JSON.stringify({ mfaToken }),
  });
  return r.data;
}

/** Confirms that enrolment with the first code, which also finishes the sign-in (session cookie
 *  set). Resolves to the recovery codes, shown once. */
export async function confirmRequiredMfaSetup(mfaToken: string, code: string): Promise<string[]> {
  const r = await apiFetch<{ data: { recoveryCodes?: string[] } }>("/auth/mfa/setup/confirm", {
    method: "POST",
    body: JSON.stringify({ mfaToken, code: code.trim() }),
  });
  return r.data.recoveryCodes ?? [];
}

/** Answers a sign-in that offered `webauthn` among its `mfaMethods` with a security key; sets
 *  the session cookie. Rejects with `webauthn_invalid` (a refused answer, which also counts toward
 *  the step's tries) or `mfa_challenge`. */
export async function loginWithSecurityKey(mfaToken: string) {
  const begun = await apiFetch<{ data: { options: CredentialOptionsJSON } }>(
    "/auth/login/webauthn/options",
    { method: "POST", body: JSON.stringify({ mfaToken }) },
  );
  const credential = await getCredential(begun.data.options);
  await apiFetch("/auth/login/webauthn", {
    method: "POST",
    body: JSON.stringify({ mfaToken, credential }),
  });
}

/** Signs in with a passkey: no email, no password, no second step. Starts the ceremony, asks the
 *  device, finishes; sets the session cookie. `tenantId` names the tenant when the page does not
 *  (the server also reads `X-Tenant-ID` from a front proxy). For the email field's autofill, pass
 *  `mediation: "conditional"` and an `AbortSignal` to cancel it when the person types a password.
 *  Rejects with `webauthn_invalid`, `sso_required`, `passkey_disabled` or `webauthn_disabled`. */
export async function loginWithPasskey(
  opts: {
    tenantId?: string;
    mediation?: CredentialMediationRequirement;
    signal?: AbortSignal;
    /** Called once the person picked a passkey, before the server checks it. */
    onPicked?: () => void;
  } = {},
): Promise<{ token?: string; tenantId?: string }> {
  const begun = await apiFetch<{
    data: { ceremonyId: string; options: CredentialOptionsJSON };
  }>("/auth/login/passkey/options", { method: "POST", body: JSON.stringify({}) });
  const credential = await getCredential(begun.data.options, {
    mediation: opts.mediation,
    signal: opts.signal,
  });
  opts.onPicked?.();
  const r = await apiFetch<{ data: { token?: string; tenantId?: string } }>("/auth/login/passkey", {
    method: "POST",
    body: JSON.stringify({
      ceremonyId: begun.data.ceremonyId,
      credential,
      ...(opts.tenantId ? { tenantId: opts.tenantId } : {}),
    }),
  });
  return r.data;
}

/** Enrols a security key for the sign-in that answered `mfaSetupRequired` (instead of an
 *  authenticator app); finishes the sign-in (session cookie set) and resolves to the recovery
 *  codes, shown once. */
export async function registerRequiredSecurityKey(mfaToken: string): Promise<string[]> {
  const begun = await apiFetch<{ data: { options: CredentialOptionsJSON } }>(
    "/auth/mfa/webauthn/setup/options",
    { method: "POST", body: JSON.stringify({ mfaToken }) },
  );
  const credential: CredentialJSON = await createCredential(begun.data.options);
  const r = await apiFetch<{ data: { recoveryCodes?: string[] } }>(
    "/auth/mfa/webauthn/setup/confirm",
    { method: "POST", body: JSON.stringify({ mfaToken, credential }) },
  );
  return r.data.recoveryCodes ?? [];
}

export type SsoDiscovery = { ssoAvailable: boolean; tenantId?: string; startUrl?: string };

/** Whether the email's domain belongs to exactly one tenant with single sign-on, and where to
 *  start it (`startUrl`, a full-page navigation to the identity provider). */
export async function discoverSso(email: string): Promise<SsoDiscovery> {
  const r = await apiFetch<{ data: SsoDiscovery }>(
    `/auth/sso/discover?email=${encodeURIComponent(email.trim())}`,
  );
  return r.data;
}

/** A short "Chrome on Windows" style label from a User-Agent string; the raw string otherwise. */
export function describeUserAgent(ua: string): string {
  if (!ua) return "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : /curl\//.test(ua)
              ? "curl"
              : "";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad|iOS/.test(ua)
        ? "iOS"
        : /Mac OS X|Macintosh/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  if (!browser && !os) return ua.length > 60 ? `${ua.slice(0, 57)}…` : ua;
  return [browser, os].filter(Boolean).join(" · ");
}

/** Text for an error from an MFA step. */
export function describeMfaError(err: unknown, t: TFunction): string {
  if (err instanceof WebAuthnUnsupportedError) return t("security.webauthnUnsupported");
  if (isWebAuthnCancelled(err)) return t("security.keyCancelled");
  if (isWebAuthnAlreadyRegistered(err)) return t("security.keyAlreadyRegistered");
  const code = err instanceof ApiError ? err.code : undefined;
  switch (code) {
    case "webauthn_invalid":
      return t("security.keyInvalid");
    case "webauthn_limit":
      return t("security.keyLimit");
    case "webauthn_disabled":
    case "passkey_disabled":
      return t("security.keysUnavailable");
    case "wrong_password":
      return t("security.wrongPassword");
    case "account_locked":
      return t("security.accountLocked");
    case "sso_required":
      return t("security.ssoRequired");
    case "webauthn_key_not_allowed":
      return t("security.keyNotAllowed");
    case "mfa_invalid_code":
      return t("security.invalidCode");
    case "mfa_challenge":
      return t("security.challengeExpired");
    case "mfa_already_on":
      return t("security.alreadyOn");
    case "mfa_not_enrolled":
      return t("security.notEnrolled");
    default:
      return err instanceof Error && err.message ? err.message : t("common.somethingWentWrong");
  }
}

/** Text for how a session was opened ("" when it was not recorded). */
export function describeSignInMethod(method: SignInMethod | undefined, t: TFunction): string {
  return method ? t(`security.signInMethod.${method}`) : "";
}
