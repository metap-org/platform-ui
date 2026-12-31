import { useState, type ReactNode } from "react";
import {
  PageHeader,
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  SettingsRow,
  SettingsSection,
  Skeleton,
  toast,
} from "@metap/ui";
import { useTranslation } from "react-i18next";
import { GoTo } from "../accounts/GoTo";
import { ApiErrorMessage } from "../api/ApiErrorMessage";
import { relativeTime } from "../lib/dates";
import { DataList, type DataListColumn } from "../list/DataList";
import { useAuth } from "./AuthContext";
import { MfaCodeInput, MfaEnrollmentFlow, RecoveryCodesPanel } from "./MfaEnrollment";
import { SecurityKeysSection } from "./SecurityKeysSection";
import {
  describeMfaError,
  describeSignInMethod,
  describeUserAgent,
  useAccountSecurityActions,
  useMfaStatus,
  useMySessions,
  type LoginSession,
} from "./securityApi";

/**
 * The signed-in person's own security settings (roadmap 115 M3/M4): two-factor authentication
 * (turn on with an authenticator app, new recovery codes, turn off) and the login sessions open
 * on their account across tenants and devices. Mount it on a signed-in route of the app (the
 * shell's account menu links to `accountSecurityPath`, `/account/security` by default). In a workspace
 * of an accounts service (`AuthProvider accountsUrl`) it goes there, where the account is.
 */
export function AccountSecurityPage({
  children,
}: {
  /** More sections, above the others. */
  children?: ReactNode;
} = {}) {
  const { t } = useTranslation();
  const { accountsUrl } = useAuth();
  if (accountsUrl) return <GoTo url={`${accountsUrl}/account/security`} />;
  return (
    <div>
      <PageHeader title={t("security.title")} description={t("security.subtitle")} />
      <div className="flex flex-col gap-4">
        {children}
        <TwoFactorSection />
        <SecurityKeysSection />
        <SessionsSection />
      </div>
    </div>
  );
}

type MfaDialog = "enable" | "disable" | "regenerate" | null;

function TwoFactorSection() {
  const { t } = useTranslation();
  const status = useMfaStatus();
  const actions = useAccountSecurityActions();
  const [dialog, setDialog] = useState<MfaDialog>(null);
  // `enabled` is any second factor (a security key counts); the authenticator app is `totp`.
  const enabled = status.data?.enabled ?? false;
  const totp = status.data?.totp ?? enabled;
  const keys = status.data?.webauthn ?? [];
  const left = status.data?.recoveryCodesLeft ?? 0;

  return (
    <SettingsSection
      title={t("security.mfaTitle")}
      description={t("security.mfaDescription")}
      actions={
        status.data ? (
          <Badge variant={enabled ? "success-soft" : "outline"}>
            {enabled ? t("security.mfaOn") : t("security.mfaOff")}
          </Badge>
        ) : null
      }
    >
      {status.isLoading ? (
        <div className="px-4 py-3">
          <Skeleton className="h-8 w-full" />
        </div>
      ) : status.error ? (
        <div className="px-4 py-3">
          <ApiErrorMessage error={status.error} />
        </div>
      ) : (
        <>
          {totp ? (
            <SettingsRow
              label={t("security.authenticatorApp")}
              description={t("security.authenticatorOnHint")}
            >
              <Button size="sm" variant="outline" onClick={() => setDialog("disable")}>
                {t("security.disable")}
              </Button>
            </SettingsRow>
          ) : (
            <SettingsRow
              label={t("security.authenticatorApp")}
              description={t("security.mfaOffHint")}
            >
              <Button size="sm" onClick={() => setDialog("enable")}>
                {t("security.enable")}
              </Button>
            </SettingsRow>
          )}
          {enabled ? (
            <SettingsRow
              label={t("security.recoveryCodes")}
              description={t("security.recoveryLeft", { count: left })}
              meta={
                left <= 2 ? (
                  <span className="text-destructive">{t("security.recoveryLow")}</span>
                ) : null
              }
            >
              <Button size="sm" variant="outline" onClick={() => setDialog("regenerate")}>
                {t("security.regenerate")}
              </Button>
            </SettingsRow>
          ) : null}
        </>
      )}

      <Dialog open={dialog === "enable"} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("security.enableTitle")}</DialogTitle>
          </DialogHeader>
          {dialog === "enable" ? (
            <MfaEnrollmentFlow
              begin={actions.beginMfaEnrollment}
              confirm={actions.confirmMfaEnrollment}
              onCancel={() => setDialog(null)}
              onDone={() => {
                setDialog(null);
                toast(t("security.enabledToast"));
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <CodeConfirmDialog
        open={dialog === "disable"}
        title={t("security.disableTitle")}
        description={
          keys.length > 0
            ? `${t("security.disableDescription")} ${t("security.disableAlsoKeys")}`
            : t("security.disableDescription")
        }
        submitLabel={t("security.disable")}
        destructive
        canUseKey={keys.length > 0}
        onClose={() => setDialog(null)}
        onSubmit={async (code) => {
          await actions.disableMfa(code);
          setDialog(null);
          toast(t("security.disabledToast"));
          return null;
        }}
      />

      <CodeConfirmDialog
        open={dialog === "regenerate"}
        title={t("security.regenerateTitle")}
        description={t("security.regenerateDescription")}
        submitLabel={t("security.regenerate")}
        canUseKey={keys.length > 0}
        onClose={() => setDialog(null)}
        onSubmit={(code) => actions.regenerateRecoveryCodes(code)}
      />
    </SettingsSection>
  );
}

/** Asks for a current code before a change to MFA; shows new recovery codes when `onSubmit`
 *  returns them. */
function CodeConfirmDialog({
  open,
  title,
  description,
  submitLabel,
  destructive,
  canUseKey,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  description: string;
  submitLabel: string;
  destructive?: boolean;
  /** The person has a security key, so they can confirm with it instead of typing a code. */
  canUseKey?: boolean;
  onClose: () => void;
  onSubmit: (code: string) => Promise<string[] | null>;
}) {
  const { t } = useTranslation();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);

  function close() {
    setCode("");
    setError(null);
    setCodes(null);
    onClose();
  }

  const actions = useAccountSecurityActions();

  async function submit(proof: string = code) {
    setBusy(true);
    setError(null);
    try {
      const result = await onSubmit(proof);
      if (result) setCodes(result);
    } catch (err) {
      setError(describeMfaError(err, t));
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {codes ? null : <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {codes ? (
          <RecoveryCodesPanel codes={codes} onDone={close} />
        ) : (
          <div className="flex flex-col gap-4">
            {error ? <Alert variant="destructive">{error}</Alert> : null}
            <MfaCodeInput
              autoFocus
              label={t("security.codeOrRecoveryLabel")}
              value={code}
              onChange={setCode}
              onSubmit={() => void submit()}
            />
            {canUseKey ? (
              <Button
                size="sm"
                variant="outline"
                className="self-start"
                disabled={busy}
                onClick={() =>
                  void actions
                    .confirmWithKey()
                    .then(({ token }) => submit(token))
                    .catch((err: unknown) => setError(describeMfaError(err, t)))
                }
              >
                {t("security.confirmWithKey")}
              </Button>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={close}>
                {t("shell.cancel")}
              </Button>
              <Button
                variant={destructive ? "destructive" : "default"}
                onClick={() => void submit()}
                disabled={!code.trim()}
                loading={busy}
              >
                {submitLabel}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SessionsSection() {
  const { t, i18n } = useTranslation();
  const sessions = useMySessions();
  const actions = useAccountSecurityActions();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const rows = sessions.data ?? [];
  const others = rows.filter((s) => !s.current).length;

  async function run(id: string, fn: () => Promise<unknown>) {
    setBusyId(id);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err);
    } finally {
      setBusyId(null);
    }
  }

  const columns: DataListColumn<LoginSession>[] = [
    {
      key: "device",
      header: t("security.sessionDevice"),
      minWidth: 240,
      grow: 2,
      required: true,
      cell: (s) => (
        <span className="flex items-center gap-2">
          <span className="truncate" title={s.userAgent}>
            {describeUserAgent(s.userAgent) || t("security.unknownDevice")}
          </span>
          {s.current ? <Badge variant="outline">{t("security.thisSession")}</Badge> : null}
        </span>
      ),
    },
    { key: "ip", header: t("security.sessionIp"), width: "9rem", cell: (s) => s.ip || "—" },
    {
      key: "method",
      header: t("security.sessionMethod"),
      width: "11rem",
      cell: (s) => describeSignInMethod(s.signInMethod, t) || "—",
    },
    // The id of a workspace says nothing to a person, so the column needs a name to show.
    ...(rows.some((s) => s.tenantName)
      ? [
          {
            key: "tenant",
            header: t("security.sessionTenant"),
            cell: (s: LoginSession) => s.tenantName || "—",
          },
        ]
      : []),
    {
      key: "lastSeen",
      header: t("security.sessionLastSeen"),
      width: "10rem",
      cell: (s) => <span title={s.lastSeenAt}>{relativeTime(s.lastSeenAt, i18n.language)}</span>,
    },
    {
      key: "created",
      header: t("security.sessionCreated"),
      width: "10rem",
      cell: (s) => <span title={s.createdAt}>{relativeTime(s.createdAt, i18n.language)}</span>,
    },
  ];

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">{t("security.sessionsTitle")}</h2>
        <Button
          size="sm"
          variant="outline"
          disabled={others === 0}
          loading={busyId === "others"}
          onClick={() =>
            void run("others", async () => {
              const count = await actions.revokeOtherSessions();
              toast(t("security.othersRevoked", { count }));
            })
          }
        >
          {t("security.revokeOthers")}
        </Button>
      </div>
      <DataList
        embedded
        title={t("security.sessionsTitle")}
        rows={rows}
        getRowId={(s) => s.id}
        columns={columns}
        loading={sessions.isLoading}
        error={sessions.error}
        emptyText={t("security.noSessions")}
        onRefresh={() => void sessions.refetch()}
        refreshing={sessions.isFetching}
        bodyClassName="max-h-[60vh]"
        banner={error ? <ApiErrorMessage error={error} /> : null}
        rowActionsWidth="110px"
        rowActions={(s) =>
          s.current ? null : (
            <Button
              size="sm"
              variant="ghost"
              loading={busyId === s.id}
              onClick={() => void run(s.id, () => actions.revokeSession(s.id))}
            >
              {t("security.revoke")}
            </Button>
          )
        }
      />
    </section>
  );
}
