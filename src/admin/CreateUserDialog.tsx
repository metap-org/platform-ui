import { useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  MultiSelect,
  toast,
} from "@metap/ui";
import { useTranslation } from "react-i18next";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { useRoles, useUserAdminActions } from "./userAdminApi";
import { useActionError, roleOptions, InviteLinkNotice } from "./userAdminShared";

/** Adds someone: by invitation (default — they choose their own password from the emailed link)
 *  or, ticking "set a password now", with a password the admin passes on. Where people sign in at the accounts service,
 *  a workspace has no passwords and only invites. */
export function CreateUserDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const { accountsUrl } = useAuth();
  const { createUser, inviteUser } = useUserAdminActions();
  const { data: roles } = useRoles();
  const describe = useActionError();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [withPassword, setWithPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);
  const [manualLink, setManualLink] = useState<string | null>(null);

  function close() {
    setEmail("");
    setDisplayName("");
    setWithPassword(false);
    setPassword("");
    setPicked([]);
    setError(null);
    setFieldErrors({});
    setManualLink(null);
    onOpenChange(false);
  }

  async function handleSubmit() {
    setSaving(true);
    setError(null);
    setFieldErrors({});
    try {
      if (withPassword) {
        const result = await createUser({
          email: email.trim(),
          displayName: displayName.trim() || undefined,
          password: password || undefined,
          roles: picked,
        });
        toast(
          result.createdIdentity
            ? t("admin.users.created", { email: result.user.email })
            : t("admin.users.addedExisting", { email: result.user.email }),
        );
        close();
        return;
      }
      const result = await inviteUser({
        email: email.trim(),
        displayName: displayName.trim() || undefined,
        roles: picked,
      });
      if (result.emailSent) {
        toast(t("admin.users.invited", { email: result.user.email }));
        close();
      } else {
        setManualLink(result.acceptUrl);
      }
    } catch (err) {
      setError(describe(err));
      if (err instanceof ApiError && err.fieldErrors) setFieldErrors(err.fieldErrors);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("admin.users.createTitle")}</DialogTitle>
        </DialogHeader>
        {manualLink ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm">{t("admin.users.invitedNoEmail", { email: email.trim() })}</p>
            <InviteLinkNotice url={manualLink} />
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {error ? <Alert variant="destructive">{error}</Alert> : null}
            <Input
              label={t("admin.users.email")}
              type="email"
              value={email}
              error={fieldErrors.email?.[0]}
              onChange={(event) => setEmail(event.currentTarget.value)}
            />
            <Input
              label={t("admin.users.displayName")}
              value={displayName}
              onChange={(event) => setDisplayName(event.currentTarget.value)}
            />
            <MultiSelect
              label={t("admin.users.rolesLabel")}
              placeholder={t("admin.users.rolesPlaceholder")}
              options={roleOptions(roles)}
              value={picked}
              onChange={setPicked}
              error={fieldErrors.roles?.[0]}
            />
            {accountsUrl ? null : (
              <Checkbox
                label={t("admin.users.setPasswordNow")}
                checked={withPassword}
                onCheckedChange={setWithPassword}
              />
            )}
            {withPassword ? (
              <Input
                label={t("admin.users.password")}
                type="password"
                autoComplete="new-password"
                value={password}
                error={fieldErrors.password?.[0]}
                helperText={t("admin.users.passwordHint")}
                onChange={(event) => setPassword(event.currentTarget.value)}
              />
            ) : (
              <p className="text-xs text-muted-foreground">
                {t(accountsUrl ? "admin.users.inviteAccountHint" : "admin.users.inviteHint")}
              </p>
            )}
          </div>
        )}
        <DialogFooter>
          {manualLink ? (
            <Button onClick={close}>{t("admin.users.done")}</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={close}>
                {t("shell.cancel")}
              </Button>
              <Button loading={saving} disabled={!email.trim()} onClick={() => void handleSubmit()}>
                {withPassword ? t("admin.users.add") : t("admin.users.sendInvite")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
