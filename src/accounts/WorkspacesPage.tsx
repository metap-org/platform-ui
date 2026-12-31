import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Alert, Button, buttonVariants, Input, Spinner } from "@metap/ui";
import { useTranslation } from "react-i18next";
import { ApiError } from "../api/client";
import { ApiErrorMessage } from "../api/ApiErrorMessage";
import { useAuth } from "../auth/AuthContext";
import { AuthPanel } from "../auth/AuthLayout";
import { mayFocusFirst, useFieldErrors } from "../auth/formHelpers";
import { useNavigationAdapter } from "../navigation/NavigationContext";
import { toAddress } from "./address";
import { makeWorkspace, startWith, useMyAccount, useMyWorkspaces } from "./accountsApi";
import type { MyWorkspace } from "./accountsApi";

/** A fresh sign-in there each time, as the browser may still have the session of somebody else. */
const enter = (workspace: MyWorkspace) => startWith("accounts", "/", { at: workspace.url });

/**
 * The workspaces of whoever is signed in at the accounts service: invitations first. Somebody with one workspace
 * goes there at once, unless the address says `?choose=1`, as the menu of a workspace does. Somebody without any
 * makes one here.
 */
export function WorkspacesPage({
  baseDomain,
  newPath = "/workspaces/new",
  accountPath = "/account/security",
}: {
  /** What the addresses of the workspaces end with. */
  baseDomain: string;
  /** Where `NewWorkspacePage` is. */
  newPath?: string;
  /** Where `MyAccountPage` is. */
  accountPath?: string;
}) {
  const { t } = useTranslation();
  const nav = useNavigationAdapter();
  const { data: all, error, refetch } = useMyWorkspaces();
  const { data: account } = useMyAccount();
  const [choose] = useState(() => new URLSearchParams(window.location.search).has("choose"));
  const only = !choose && all?.length === 1 && all[0]?.state === "active" ? all[0] : undefined;
  useEffect(() => {
    if (only) window.location.replace(enter(only));
  }, [only]);

  const hint = account ? t("accounts.signedInAs", { email: account.email }) : undefined;
  if (error) {
    return (
      <AuthPanel title={t("accounts.workspaces")} hint={hint}>
        <ApiErrorMessage error={error} />
        <Button variant="outline" onClick={() => void refetch()}>
          {t("accounts.tryAgain")}
        </Button>
        <AccountLinks accountPath={accountPath} />
      </AuthPanel>
    );
  }
  if (!all || only) {
    return (
      <AuthPanel title={t(only ? "accounts.opening" : "accounts.workspaces")} hint={only?.name}>
        <Spinner />
      </AuthPanel>
    );
  }
  if (all.length === 0) {
    return (
      <AuthPanel title={t("accounts.firstTitle")} hint={t("accounts.firstHint")}>
        <NewWorkspaceForm baseDomain={baseDomain} />
        <p className="text-sm text-muted-foreground">
          {t("accounts.firstInvited", { email: account?.email ?? "" })}
        </p>
        <AccountLinks accountPath={accountPath} />
      </AuthPanel>
    );
  }
  const invited = all.filter((workspace) => workspace.state === "invited");
  const mine = all.filter((workspace) => workspace.state === "active");
  return (
    <AuthPanel title={t("accounts.workspaces")} hint={hint}>
      {invited.length ? (
        <Group title={t("accounts.invitations")}>
          {invited.map((workspace) => (
            <Line key={workspace.tenantId} workspace={workspace} action={t("accounts.join")} />
          ))}
        </Group>
      ) : null}
      {mine.length ? (
        <Group title={invited.length ? t("accounts.yours") : undefined}>
          {mine.map((workspace) => (
            <Line key={workspace.tenantId} workspace={workspace} />
          ))}
        </Group>
      ) : null}
      <nav.Link to={newPath} className={buttonVariants({ variant: "outline" })}>
        {t("accounts.newWorkspace")}
      </nav.Link>
      <AccountLinks accountPath={accountPath} />
    </AuthPanel>
  );
}

function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      {title ? <h2 className="text-sm font-medium text-muted-foreground">{title}</h2> : null}
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {children}
      </ul>
    </section>
  );
}

/** All of the line opens the workspace, so there is no small thing to aim at. */
function Line({ workspace, action }: { workspace: MyWorkspace; action?: string }) {
  return (
    <li>
      <a
        href={enter(workspace)}
        className="flex items-center gap-3 px-3 py-2.5 hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
      >
        <span
          aria-hidden
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-sm font-semibold text-primary"
        >
          {workspace.name.slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">
            {workspace.name}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {new URL(workspace.url).host}
          </span>
        </span>
        <span className="shrink-0 text-sm font-medium text-primary" aria-hidden={!action}>
          {action ?? "→"}
        </span>
      </a>
    </li>
  );
}

function AccountLinks({ accountPath }: { accountPath: string }) {
  const { t } = useTranslation();
  const nav = useNavigationAdapter();
  const { logout } = useAuth();
  return (
    <div className="flex justify-between text-sm">
      <nav.Link to={accountPath} className="text-primary hover:underline">
        {t("shell.accountSecurity")}
      </nav.Link>
      <button
        type="button"
        className="text-primary hover:underline"
        onClick={() => void logout().then(() => nav.navigate(nav.toLogin(), { replace: true }))}
      >
        {t("shell.logout")}
      </button>
    </div>
  );
}

/** Makes one more workspace. `backTo` is where `WorkspacesPage` is. */
export function NewWorkspacePage({
  baseDomain,
  backTo = "/?choose=1",
}: {
  baseDomain: string;
  backTo?: string;
}) {
  const { t } = useTranslation();
  const nav = useNavigationAdapter();
  return (
    <AuthPanel title={t("accounts.newWorkspace")}>
      <NewWorkspaceForm baseDomain={baseDomain} />
      <nav.Link to={backTo} className="text-sm text-primary hover:underline">
        {t("accounts.backToWorkspaces")}
      </nav.Link>
    </AuthPanel>
  );
}

const TAKEN = ["workspace_name_taken", "workspace_address_taken", "workspace_address_invalid"];

function NewWorkspaceForm({ baseDomain }: { baseDomain: string }) {
  const { t } = useTranslation();
  const { errors, formProps } = useFieldErrors();
  const [name, setName] = useState("");
  // null until typed: then it follows the name.
  const [typedAddress, setTypedAddress] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const address = typedAddress ?? toAddress(name, baseDomain).slice(0, 40);

  async function make(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      // Stays busy: the browser is leaving.
      window.location.assign(enter(await makeWorkspace(name.trim(), address)));
    } catch (failure) {
      setBusy(false);
      const code = failure instanceof ApiError ? failure.code : "";
      if (TAKEN.includes(code)) setRefused(code);
      else if (code === "too_many_workspaces") setError(t("accounts.tooMany"));
      else setError(code ? (failure as ApiError).message : t("common.somethingWentWrong"));
    }
  }

  return (
    <form {...formProps} onSubmit={(event) => void make(event)} className="flex flex-col gap-4">
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <Input
        label={t("accounts.workspaceName")}
        name="workspace"
        required
        maxLength={100}
        autoFocus={mayFocusFirst()}
        error={refused === "workspace_name_taken" ? t(`accounts.${refused}`) : errors.workspace}
        value={name}
        onChange={(event) => {
          setName(event.currentTarget.value);
          setRefused(null);
        }}
      />
      <Input
        label={t("accounts.address")}
        name="address"
        title={t("accounts.addressHint")}
        required
        autoCapitalize="none"
        spellCheck={false}
        pattern="[a-z0-9][a-z0-9\-]*[a-z0-9]"
        minLength={3}
        maxLength={40}
        helperText={t("accounts.addressHint")}
        error={
          refused && refused !== "workspace_name_taken" ? t(`accounts.${refused}`) : errors.address
        }
        endAdornment={<span className="text-sm">.{baseDomain}</span>}
        style={{ paddingRight: `calc(${baseDomain.length + 1}ch + 1rem)` }}
        value={address}
        onChange={(event) => {
          setTypedAddress(event.currentTarget.value.toLowerCase());
          setRefused(null);
        }}
      />
      <Button type="submit" loading={busy}>
        {t("accounts.makeWorkspace")}
      </Button>
      {busy ? <p className="text-sm text-muted-foreground">{t("accounts.making")}</p> : null}
    </form>
  );
}
