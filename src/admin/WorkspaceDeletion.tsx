import { useState } from "react";
import {
  Alert,
  Button,
  buttonVariants,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  SettingsRow,
  SettingsSection,
  toast,
} from "@metap/ui";
import { useTranslation } from "react-i18next";
import { startWith } from "../accounts/accountsApi";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { formatDateTime } from "../lib/dates";
import { useNavigationAdapter } from "../navigation/NavigationContext";
import { requestWorkspaceDeletion, type WorkspaceDeletion } from "./workspaceAdminApi";
import { errorText } from "./workspaceErrorText";

/** The owner deletes the workspace. It closes at once and can be opened again until the date in the answer. */
export function WorkspaceDeletionSection({ name }: { name: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <SettingsSection
      title={t("workspace.deleteTitle")}
      description={t("workspace.deleteDescription")}
    >
      <SettingsRow label={t("workspace.delete")} description={t("workspace.deleteUndo")}>
        <Button variant="destructive" size="sm" onClick={() => setOpen(true)}>
          {t("workspace.delete")}
        </Button>
        {open ? <DeletionDialog name={name} onClose={() => setOpen(false)} /> : null}
      </SettingsRow>
    </SettingsSection>
  );
}

function DeletionDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { logout, accountsUrl } = useAuth();
  const nav = useNavigationAdapter();
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<WorkspaceDeletion | null>(null);
  // The password is at the accounts service, so one signs in there once more.
  const [again, setAgain] = useState(false);
  const ready = typed.trim() === name && (password !== "" || accountsUrl !== undefined);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      setDone(await requestWorkspaceDeletion(typed.trim(), password, code.trim()));
    } catch (err) {
      if (err instanceof ApiError && err.code === "sign_in_again") setAgain(true);
      else setError(errorText(err, t("common.somethingWentWrong")));
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    setBusy(true);
    await logout();
    nav.navigate("/login");
  }

  // Once it is done there is nothing to go back to: the workspace is closed.
  const close = () => (done ? void leave() : busy ? undefined : onClose());
  return (
    <Dialog open onOpenChange={(next) => !next && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t(done ? "workspace.deleteClosed" : "workspace.deleteNamed", { name })}
          </DialogTitle>
          <DialogDescription>
            {done
              ? t("workspace.deleteScheduled", { when: formatDateTime(done.effectiveAt) })
              : t("workspace.deleteWarning")}
          </DialogDescription>
        </DialogHeader>
        {done ? (
          <Outcome link={done.cancelLink} />
        ) : again ? (
          <Alert className="flex flex-col items-start gap-3">
            {t("accounts.confirmAgain")}
            <a
              href={startWith("accounts", window.location.pathname + window.location.search, {
                again: true,
              })}
              className={buttonVariants({ size: "sm" })}
            >
              {t("accounts.signInAgain")}
            </a>
          </Alert>
        ) : (
          <form
            id="delete-workspace"
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (ready && !busy) void submit();
            }}
          >
            {error ? <Alert variant="destructive">{error}</Alert> : null}
            <Input
              label={t("workspace.deleteTypeName", { name })}
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.currentTarget.value)}
            />
            {accountsUrl ? null : (
              <>
                <Input
                  label={t("account.currentPassword")}
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.currentTarget.value)}
                />
                <Input
                  label={t("workspace.deleteCode")}
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(event) => setCode(event.currentTarget.value)}
                />
              </>
            )}
          </form>
        )}
        <DialogFooter>
          {done ? (
            <Button loading={busy} onClick={() => void leave()}>
              {t("workspace.deleteLeave")}
            </Button>
          ) : (
            <>
              <Button variant="outline" disabled={busy} onClick={onClose}>
                {t("shell.cancel")}
              </Button>
              <Button
                variant="destructive"
                type="submit"
                form="delete-workspace"
                loading={busy}
                disabled={!ready || again}
              >
                {t("workspace.delete")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The link is only in the answer when no email went out, and is then shown this once. */
function Outcome({ link }: { link?: string }) {
  const { t } = useTranslation();
  if (!link) return <Alert>{t("workspace.deleteMailed")}</Alert>;
  return (
    <Alert className="flex flex-col gap-2">
      <span className="text-sm">{t("workspace.deleteNotMailed")}</span>
      <div className="flex items-center gap-2">
        <Input readOnly value={link} aria-label={t("workspace.deleteLink")} />
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void navigator.clipboard
              .writeText(link)
              .then(() => toast(t("admin.users.inviteLinkCopied")))
          }
        >
          {t("admin.users.copy")}
        </Button>
      </div>
    </Alert>
  );
}
