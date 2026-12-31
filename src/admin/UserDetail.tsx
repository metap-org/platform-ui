import { useState } from "react";
import {
  Badge,
  Button,
  buttonVariants,
  Input,
  MultiSelect,
  SettingsRow,
  SettingsSection,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  toast,
} from "@metap/ui";
import { useTranslation } from "react-i18next";
import { ApiErrorMessage } from "../api/ApiErrorMessage";
import { useAuth } from "../auth/AuthContext";
import { relativeTime } from "../lib/dates";
import { useNavigationAdapter } from "../navigation/NavigationContext";
import { AdminHistory } from "./AdminHistory";
import { ConfirmButton } from "./ConfirmButton";
import { UserScopedRoles, type RoleScope } from "./UserScopedRoles";
import { useRoles, useUser, useUserAdminActions, useUserAudit } from "./userAdminApi";
import {
  useActionError,
  statusVariant,
  Initials,
  roleOptions,
  InviteLinkNotice,
} from "./userAdminShared";

export function UserHistory({ userId }: { userId: string }) {
  return <AdminHistory audit={useUserAudit(userId)} />;
}

export function UserDetail({
  userId,
  selfId,
  onClose,
  accountSecurityHref,
  roleScopes = [],
}: {
  userId: string;
  selfId: string | null;
  onClose: () => void;
  accountSecurityHref: string | null;
  roleScopes?: RoleScope[];
}) {
  const { t, i18n } = useTranslation();
  const nav = useNavigationAdapter();
  const { accountsUrl } = useAuth();
  const { data: user, isLoading, error } = useUser(userId);
  const { data: roles } = useRoles();
  const actions = useUserAdminActions();
  const describe = useActionError();
  // Unsaved edit of the display name; null shows the saved value.
  const [draftName, setDraftName] = useState<string | null>(null);
  // Unsaved role picks; null shows the saved roles. Applied only on "Save".
  const [draftRoles, setDraftRoles] = useState<string[] | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [resentLink, setResentLink] = useState<string | null>(null);

  if (isLoading) return <Spinner />;
  if (error) return <ApiErrorMessage error={error} />;
  if (!user) return null;
  const current = user;
  const displayName = draftName ?? current.displayName;

  async function run(name: string, fn: () => Promise<unknown>, done?: string) {
    setBusy(name);
    try {
      await fn();
      if (done) toast(done);
    } catch (err) {
      toast(describe(err), { variant: "destructive" });
    } finally {
      setBusy(null);
    }
  }

  function saveName() {
    void run(
      "profile",
      async () => {
        await actions.updateUser(current.id, displayName.trim());
        setDraftName(null);
      },
      t("admin.users.saved"),
    );
  }

  const pickedRoles = draftRoles ?? current.roles;
  const rolesChanged =
    pickedRoles.length !== current.roles.length ||
    pickedRoles.some((r) => !current.roles.includes(r));

  function saveRoles() {
    const added = pickedRoles.filter((r) => !current.roles.includes(r));
    const removed = current.roles.filter((r) => !pickedRoles.includes(r));
    void run(
      "roles",
      async () => {
        for (const role of added) await actions.assignRole(current.id, role);
        for (const role of removed) await actions.revokeRole(current.id, role);
        setDraftRoles(null);
      },
      t("admin.users.rolesSaved"),
    );
  }

  const isSelf = current.id === selfId;
  const canResetPassword = current.authProvider === "local" && !current.sharedIdentity && !isSelf;
  const nameChanged = displayName.trim() !== current.displayName;
  const invited = current.status === "invited";

  return (
    <div className="flex flex-col gap-4">
      {/* Who: identity, what marks them out, and when they were added and last signed in. */}
      <div className="flex items-start gap-3">
        <Initials text={current.displayName || current.email} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-base font-semibold text-foreground">
              {current.displayName || current.email}
            </span>
            {isSelf ? <Badge variant="outline">{t("admin.users.you")}</Badge> : null}
            {current.isOwner ? <Badge variant="secondary">{t("admin.users.owner")}</Badge> : null}
            {current.authProvider !== "local" ? (
              <Badge variant="outline">{t("admin.users.sso")}</Badge>
            ) : null}
          </div>
          {current.displayName ? (
            <div className="truncate text-sm text-muted-foreground">{current.email}</div>
          ) : null}
          <div className="mt-1 text-xs text-muted-foreground">
            {t("admin.users.createdAt", { when: relativeTime(current.createdAt, i18n.language) })}
            {" · "}
            {current.lastLoginAt
              ? t("admin.users.lastSignIn", {
                  when: relativeTime(current.lastLoginAt, i18n.language),
                })
              : t("admin.users.neverSignedIn")}
          </div>
        </div>
        <Badge variant={statusVariant(current.status)} className="shrink-0">
          {t(`admin.users.status_${current.status}`)}
        </Badge>
      </div>

      <Tabs defaultValue="info">
        <TabsList variant="line">
          <TabsTrigger value="info">{t("admin.users.tabInfo")}</TabsTrigger>
          <TabsTrigger value="history">{t("admin.users.history")}</TabsTrigger>
        </TabsList>

        <TabsContent value="info" className="flex flex-col gap-4">
          <SettingsSection title={t("admin.users.profile")}>
            <SettingsRow label={t("admin.users.displayName")} controlWidth="wide">
              <Input
                className="w-full"
                aria-label={t("admin.users.displayName")}
                placeholder={current.email}
                value={displayName}
                onChange={(event) => setDraftName(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && nameChanged) saveName();
                  if (event.key === "Escape") setDraftName(null);
                }}
              />
              {nameChanged ? (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setDraftName(null)}>
                    {t("admin.users.cancelEdit")}
                  </Button>
                  <Button size="sm" loading={busy === "profile"} onClick={saveName}>
                    {t("admin.users.save")}
                  </Button>
                </>
              ) : null}
            </SettingsRow>
            <SettingsRow label={t("admin.users.email")}>
              <span className="truncate text-sm">{current.email}</span>
            </SettingsRow>
            <SettingsRow
              label={t("admin.users.signInMethod")}
              description={current.sharedIdentity ? t("admin.users.sharedIdentity") : undefined}
            >
              <span className="text-sm">
                {accountsUrl && current.authProvider === "local"
                  ? t("security.signInMethod.account")
                  : current.authProvider === "local"
                    ? current.hasPassword
                      ? t("admin.users.signInPassword")
                      : t("admin.users.signInNoPassword")
                    : t("admin.users.signInSso", { provider: current.authProvider })}
              </span>
            </SettingsRow>
          </SettingsSection>

          <SettingsSection
            title={t("admin.users.rolesLabel")}
            description={t("admin.users.rolesHint")}
          >
            <SettingsRow label={t("admin.users.rolesInWorkspace")} controlWidth="wide">
              <div>
                <MultiSelect
                  placeholder={t("admin.users.rolesPlaceholder")}
                  options={roleOptions(roles)}
                  value={pickedRoles}
                  onChange={setDraftRoles}
                />
              </div>
              {rolesChanged ? (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setDraftRoles(null)}>
                    {t("admin.users.cancelEdit")}
                  </Button>
                  <Button size="sm" loading={busy === "roles"} onClick={saveRoles}>
                    {t("admin.users.save")}
                  </Button>
                </>
              ) : null}
            </SettingsRow>
          </SettingsSection>

          {roleScopes.map((scope) => (
            <UserScopedRoles key={scope.type} user={current} scope={scope} />
          ))}

          {invited ? (
            <SettingsSection title={t("admin.users.invitation")}>
              <SettingsRow
                label={t("admin.users.invitationStatus")}
                description={
                  current.invitationExpiresAt
                    ? t("admin.users.invitationExpires", {
                        when: relativeTime(current.invitationExpiresAt, i18n.language),
                      })
                    : t("admin.users.invitationExpired")
                }
              >
                <Button
                  size="sm"
                  variant="outline"
                  loading={busy === "invite"}
                  onClick={() =>
                    void run("invite", async () => {
                      const result = await actions.resendInvitation(current.id);
                      setResentLink(result.emailSent ? null : result.acceptUrl);
                      if (result.emailSent)
                        toast(t("admin.users.invited", { email: current.email }));
                    })
                  }
                >
                  {t("admin.users.resendInvite")}
                </Button>
              </SettingsRow>
              {resentLink ? (
                <div className="px-4 py-3">
                  <InviteLinkNotice url={resentLink} />
                </div>
              ) : null}
            </SettingsSection>
          ) : null}

          {isSelf ? (
            <SettingsSection title={t("admin.users.access")}>
              <SettingsRow
                label={t("admin.users.ownSecurity")}
                description={t("admin.users.ownSecurityHint")}
              >
                {accountSecurityHref ? (
                  <nav.Link
                    to={accountSecurityHref}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    {t("admin.users.openAccountSecurity")}
                  </nav.Link>
                ) : null}
              </SettingsRow>
            </SettingsSection>
          ) : (
            <SettingsSection
              title={t("admin.users.access")}
              description={current.isOwner ? t("admin.users.ownerProtectedHint") : undefined}
            >
              {accountsUrl ? null : canResetPassword ? (
                <SettingsRow
                  label={t("admin.users.resetPassword")}
                  description={t("admin.users.resetPasswordHint")}
                  controlWidth="wide"
                >
                  <Input
                    className="w-full"
                    type="password"
                    autoComplete="new-password"
                    aria-label={t("admin.users.newPassword")}
                    placeholder={t("admin.users.newPassword")}
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.currentTarget.value)}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busy === "password"}
                    disabled={newPassword.length === 0}
                    onClick={() =>
                      void run(
                        "password",
                        async () => {
                          await actions.resetPassword(current.id, newPassword);
                          setNewPassword("");
                        },
                        t("admin.users.passwordReset"),
                      )
                    }
                  >
                    {t("admin.users.resetPasswordShort")}
                  </Button>
                </SettingsRow>
              ) : current.sharedIdentity ? (
                <SettingsRow
                  label={t("admin.users.resetPassword")}
                  description={t("admin.users.sharedIdentityHint")}
                />
              ) : null}
              {!accountsUrl && !current.isOwner && !invited ? (
                <SettingsRow
                  label={t("admin.users.resetMfa")}
                  description={t("admin.users.resetMfaHint")}
                >
                  <ConfirmButton
                    label={t("admin.users.resetMfaShort")}
                    description={t("admin.users.resetMfaConfirm", { email: current.email })}
                    busy={busy === "mfa"}
                    onConfirm={() =>
                      void run("mfa", () => actions.resetMfa(current.id), t("admin.users.mfaReset"))
                    }
                  />
                </SettingsRow>
              ) : null}
              {!invited ? (
                <SettingsRow
                  label={
                    current.status === "disabled"
                      ? t("admin.users.enableTitle")
                      : t("admin.users.disableTitle")
                  }
                  description={
                    current.status === "disabled"
                      ? t("admin.users.enableHint")
                      : t("admin.users.disableHint")
                  }
                >
                  {current.status === "disabled" ? (
                    <ConfirmButton
                      label={t("admin.users.enable")}
                      description={t("admin.users.enableConfirm", { email: current.email })}
                      busy={busy === "status"}
                      onConfirm={() => void run("status", () => actions.enableUser(current.id))}
                    />
                  ) : (
                    <ConfirmButton
                      label={t("admin.users.disable")}
                      description={t("admin.users.disableConfirm", { email: current.email })}
                      busy={busy === "status"}
                      disabled={current.isOwner}
                      onConfirm={() => void run("status", () => actions.disableUser(current.id))}
                    />
                  )}
                </SettingsRow>
              ) : null}
              <SettingsRow
                label={invited ? t("admin.users.withdrawInvite") : t("admin.users.removeTitle")}
                description={invited ? t("admin.users.withdrawHint") : t("admin.users.removeHint")}
              >
                <ConfirmButton
                  destructive
                  label={invited ? t("admin.users.withdrawInvite") : t("admin.users.remove")}
                  description={
                    invited
                      ? t("admin.users.withdrawInviteConfirm", { email: current.email })
                      : t("admin.users.removeConfirm", { email: current.email })
                  }
                  busy={busy === "remove"}
                  disabled={current.isOwner}
                  onConfirm={() =>
                    void run("remove", async () => {
                      await actions.removeUser(current.id);
                      onClose();
                    })
                  }
                />
              </SettingsRow>
            </SettingsSection>
          )}
        </TabsContent>

        <TabsContent value="history">
          <UserHistory userId={current.id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
