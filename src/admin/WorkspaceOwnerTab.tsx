import { useState } from "react";
import { Alert, Badge, Select, SettingsRow, SettingsSection, Skeleton, toast } from "@metap/ui";
import { useTranslation } from "react-i18next";
import { ApiErrorMessage } from "../api/ApiErrorMessage";
import { useCurrentUser } from "../auth/useCurrentUser";
import { relativeTime } from "../lib/dates";
import { ConfirmButton } from "./ConfirmButton";
import { useUsers } from "./userAdminApi";
import { useOwnerActions, useOwnerStatus } from "./workspaceAdminApi";
import { WorkspaceDeletionSection } from "./WorkspaceDeletion";

// --- Owner -------------------------------------------------------------------------------------

export function WorkspaceOwnerTab() {
  const { t, i18n } = useTranslation();
  const status = useOwnerStatus();
  const actions = useOwnerActions();
  const { data: me } = useCurrentUser();
  const admins = useUsers({ role: "admin", status: "active", offset: 0, limit: 200 });
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  if (status.isLoading) return <Skeleton className="h-40 w-full" />;
  if (status.error) return <ApiErrorMessage error={status.error} />;
  const owner = status.data;
  if (!owner) return null;
  const isOwner = me?.userId === owner.ownerMemberId;
  const candidates = (admins.data?.users ?? []).filter((u) => u.id !== owner.ownerMemberId);
  const recovery = owner.pendingRecovery;
  const recoveryTarget = recovery
    ? (admins.data?.users.find((u) => u.id === recovery.newOwnerMemberId)?.email ??
      recovery.newOwnerMemberId)
    : null;

  async function run(name: string, fn: () => Promise<void>, done: string) {
    setBusy(name);
    setError(null);
    try {
      await fn();
      toast(done);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? <ApiErrorMessage error={error} /> : null}
      {recovery ? (
        <Alert variant="destructive" className="flex flex-col gap-2">
          <span className="font-medium">{t("workspace.recoveryPendingTitle")}</span>
          <span className="text-sm">
            {t("workspace.recoveryPending", {
              by: recovery.requestedByEmail,
              to: recoveryTarget,
              when: relativeTime(recovery.effectiveAt, i18n.language),
            })}
          </span>
          <span className="text-sm">
            {t("workspace.recoveryReason", { reason: recovery.reason })}
          </span>
          <div>
            <ConfirmButton
              label={t("workspace.recoveryCancel")}
              description={t("workspace.recoveryCancelConfirm")}
              busy={busy === "cancel"}
              onConfirm={() =>
                void run("cancel", actions.cancelOwnerRecovery, t("workspace.recoveryCancelled"))
              }
            />
          </div>
        </Alert>
      ) : null}
      <SettingsSection
        title={t("workspace.ownerTitle")}
        description={t("workspace.ownerDescription")}
      >
        <SettingsRow label={t("workspace.ownerCurrent")}>
          <span className="text-sm font-medium">{owner.ownerEmail || owner.ownerMemberId}</span>
          {isOwner ? <Badge variant="outline">{t("workspace.ownerYou")}</Badge> : null}
        </SettingsRow>
        <SettingsRow
          label={t("workspace.transferTitle")}
          description={
            !isOwner
              ? t("workspace.transferOwnerOnly")
              : candidates.length === 0
                ? t("workspace.transferNoAdmins")
                : t("workspace.transferDescription")
          }
          controlWidth="wide"
        >
          {isOwner && candidates.length > 0 ? (
            <>
              <div className="min-w-0 flex-1">
                <Select
                  aria-label={t("workspace.transferTo")}
                  placeholder={t("workspace.transferPick")}
                  options={candidates.map((u) => ({
                    value: u.id,
                    label: u.displayName ? `${u.displayName} (${u.email})` : u.email,
                  }))}
                  value={target || undefined}
                  onValueChange={setTarget}
                />
              </div>
              <ConfirmButton
                label={t("workspace.transfer")}
                description={t("workspace.transferConfirm", {
                  email: candidates.find((u) => u.id === target)?.email ?? "",
                })}
                destructive
                busy={busy === "transfer"}
                disabled={!target}
                onConfirm={() =>
                  void run(
                    "transfer",
                    async () => {
                      await actions.transferOwnership(target);
                      setTarget("");
                    },
                    t("workspace.transferred"),
                  )
                }
              />
            </>
          ) : null}
        </SettingsRow>
      </SettingsSection>
      {isOwner && owner.workspaceName ? (
        <WorkspaceDeletionSection name={owner.workspaceName} />
      ) : null}
    </div>
  );
}
