import { useMemo, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  MultiSelect,
  Select,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  Skeleton,
  toast,
} from "@metap/ui";
import { useTranslation } from "react-i18next";
import { ApiErrorMessage } from "../api/ApiErrorMessage";
import { relativeTime } from "../lib/dates";
import { DataList, type DataListColumn } from "../list/DataList";
import { ConfirmButton } from "./ConfirmButton";
import { roleDisplayName, useRoles } from "./userAdminApi";
import {
  SECURITY_KEYS,
  useApiKeys,
  useServiceAccountActions,
  useServiceAccounts,
  useTenantConfig,
  type ApiKey,
  type CreatedApiKey,
  type ServiceAccount,
} from "./workspaceAdminApi";
import { errorText } from "./workspaceErrorText";

// --- Service accounts and API keys ---------------------------------------------------------------

export function WorkspaceServiceAccountsTab() {
  const { t, i18n } = useTranslation();
  const accounts = useServiceAccounts();
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = accounts.data?.find((a) => a.id === openId) ?? null;

  const columns: DataListColumn<ServiceAccount>[] = [
    {
      key: "name",
      header: t("workspace.saName"),
      required: true,
      cell: (a) => <span className="font-medium">{a.displayName}</span>,
    },
    {
      key: "roles",
      header: t("workspace.saRoles"),
      cell: (a) => (
        <span className="flex flex-wrap gap-1">
          {a.roles.map((role) => (
            <Badge key={role} variant="outline" className="font-normal">
              {role}
            </Badge>
          ))}
        </span>
      ),
    },
    {
      key: "status",
      header: t("workspace.saStatus"),
      width: "8rem",
      cell: (a) => (
        <Badge variant={a.status === "active" ? "success-soft" : "secondary"}>
          {t(`admin.users.status_${a.status}`)}
        </Badge>
      ),
    },
    {
      key: "created",
      header: t("workspace.saCreated"),
      width: "10rem",
      cell: (a) => relativeTime(a.createdAt, i18n.language),
    },
  ];

  return (
    <div>
      <DataList
        title={t("workspace.tabServiceAccounts")}
        rows={accounts.data ?? []}
        getRowId={(a) => a.id}
        columns={columns}
        loading={accounts.isLoading}
        error={accounts.error}
        emptyText={t("workspace.saEmpty")}
        onRefresh={() => void accounts.refetch()}
        refreshing={accounts.isFetching}
        onRowClick={(a) => setOpenId(a.id)}
        bodyClassName="max-h-[calc(100vh-240px)]"
        toolbar={
          <Button size="sm" onClick={() => setCreating(true)}>
            {t("workspace.saCreate")}
          </Button>
        }
      />
      <CreateServiceAccountDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(a) => {
          setCreating(false);
          setOpenId(a.id);
        }}
      />
      <Sheet open={open !== null} onOpenChange={(next) => !next && setOpenId(null)}>
        <SheetContent className="w-full sm:max-w-xl">
          {open ? (
            <>
              <SheetHeader>
                <SheetTitle>{open.displayName}</SheetTitle>
              </SheetHeader>
              <ApiKeysPanel account={open} />
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function CreateServiceAccountDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (account: ServiceAccount) => void;
}) {
  const { t } = useTranslation();
  const { data: roles } = useRoles();
  const actions = useServiceAccountActions();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function close() {
    setName("");
    setPicked([]);
    setError(null);
    onClose();
  }

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const account = await actions.createServiceAccount(name.trim(), picked);
      setName("");
      setPicked([]);
      onCreated(account);
    } catch (err) {
      setError(errorText(err, t("common.somethingWentWrong")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("workspace.saCreate")}</DialogTitle>
          <DialogDescription>{t("workspace.saCreateHint")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {error ? <Alert variant="destructive">{error}</Alert> : null}
          <Input
            label={t("workspace.saName")}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <MultiSelect
            label={t("workspace.saRoles")}
            placeholder={t("admin.users.rolesPlaceholder")}
            options={(roles ?? []).map((role) => ({
              value: role.name,
              label: roleDisplayName(role),
            }))}
            value={picked}
            onChange={setPicked}
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            {t("shell.cancel")}
          </Button>
          <Button onClick={() => void create()} disabled={!name.trim()} loading={busy}>
            {t("workspace.saCreate")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function keyState(key: ApiKey): "active" | "expired" | "revoked" {
  if (key.revokedAt) return "revoked";
  if (key.expiresAt && new Date(key.expiresAt).getTime() <= Date.now()) return "expired";
  return "active";
}

function ApiKeysPanel({ account }: { account: ServiceAccount }) {
  const { t, i18n } = useTranslation();
  const keys = useApiKeys(account.id);
  const actions = useServiceAccountActions();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedApiKey | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const rows = useMemo(
    () =>
      // Live keys first, newest first within each group.
      [...(keys.data ?? [])].sort(
        (a, b) =>
          Number(keyState(a) !== "active") - Number(keyState(b) !== "active") ||
          b.createdAt.localeCompare(a.createdAt),
      ),
    [keys.data],
  );

  return (
    <div className="flex flex-col gap-4 pt-4">
      <div className="flex flex-wrap gap-1">
        {account.roles.map((role) => (
          <Badge key={role} variant="outline" className="font-normal">
            {role}
          </Badge>
        ))}
      </div>
      {created ? <NewKeyNotice created={created} onDismiss={() => setCreated(null)} /> : null}
      {error ? <ApiErrorMessage error={error} /> : null}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{t("workspace.securityKeysTitle")}</h3>
        <Button size="sm" onClick={() => setCreating(true)}>
          {t("workspace.keyCreate")}
        </Button>
      </div>
      {keys.isLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : keys.error ? (
        <ApiErrorMessage error={keys.error} />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("workspace.keysEmpty")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
          {rows.map((key) => {
            const state = keyState(key);
            return (
              <li key={key.id} className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{key.name}</span>
                    <Badge
                      variant={
                        state === "active"
                          ? "success-soft"
                          : state === "expired"
                            ? "warning"
                            : "secondary"
                      }
                    >
                      {t(`workspace.key_${state}`)}
                    </Badge>
                  </div>
                  <div className="font-mono text-xs text-muted-foreground">{key.prefix}…</div>
                  <div className="text-xs text-muted-foreground">
                    {t("workspace.keyCreatedAt", {
                      when: relativeTime(key.createdAt, i18n.language),
                    })}
                    {" · "}
                    {key.expiresAt
                      ? t("workspace.keyExpiresAt", {
                          when: relativeTime(key.expiresAt, i18n.language),
                        })
                      : t("workspace.keyNoExpiry")}
                    {" · "}
                    {key.lastUsedAt
                      ? t("workspace.keyLastUsed", {
                          when: relativeTime(key.lastUsedAt, i18n.language),
                        })
                      : t("workspace.keyNeverUsed")}
                  </div>
                </div>
                {state === "active" ? (
                  <ConfirmButton
                    label={t("workspace.keyRevoke")}
                    description={t("workspace.keyRevokeConfirm", { name: key.name })}
                    destructive
                    busy={busyId === key.id}
                    onConfirm={() => {
                      setBusyId(key.id);
                      setError(null);
                      void actions
                        .revokeApiKey(key)
                        .catch(setError)
                        .finally(() => setBusyId(null));
                    }}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <CreateApiKeyDialog
        open={creating}
        account={account}
        onClose={() => setCreating(false)}
        onCreated={(result) => {
          setCreating(false);
          setCreated(result);
        }}
      />
    </div>
  );
}

/** The secret of a key just created: shown once, with a copy button. */
function NewKeyNotice({ created, onDismiss }: { created: CreatedApiKey; onDismiss: () => void }) {
  const { t } = useTranslation();
  return (
    <Alert className="flex flex-col gap-2">
      <span className="text-sm font-medium">{t("workspace.keyCreatedTitle")}</span>
      <span className="text-xs">{t("workspace.keyCreatedHint")}</span>
      <code className="select-all break-all rounded bg-muted px-2 py-1 font-mono text-xs">
        {created.token}
      </code>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void navigator.clipboard
              .writeText(created.token)
              .then(() => toast(t("workspace.keyCopied")))
          }
        >
          {t("admin.users.copy")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          {t("workspace.keySaved")}
        </Button>
      </div>
    </Alert>
  );
}

const EXPIRY_CHOICES = [7, 30, 90, 365, 0] as const;

function CreateApiKeyDialog({
  open,
  account,
  onClose,
  onCreated,
}: {
  open: boolean;
  account: ServiceAccount;
  onClose: () => void;
  onCreated: (result: CreatedApiKey) => void;
}) {
  const { t } = useTranslation();
  const config = useTenantConfig();
  const actions = useServiceAccountActions();
  const cap = Number(
    config.data?.find((item) => item.key === SECURITY_KEYS.apiKeyMaxLifetimeDays)?.value ?? 0,
  );
  const choices = EXPIRY_CHOICES.filter((days) => (cap > 0 ? days > 0 && days <= cap : true));
  const [name, setName] = useState("");
  const [days, setDays] = useState<string>("90");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // With a cap below every preset, the cap itself is the only choice.
  const options = (choices.length > 0 ? [...choices] : [cap]).map((d) => ({
    value: String(d),
    label: d === 0 ? t("workspace.keyNoExpiry") : t("workspace.keyDays", { count: d }),
  }));
  const selected = options.some((o) => o.value === days) ? days : (options[0]?.value ?? "0");

  function close() {
    setName("");
    setError(null);
    onClose();
  }

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const result = await actions.createApiKey(account.id, name.trim(), Number(selected));
      setName("");
      onCreated(result);
    } catch (err) {
      setError(errorText(err, t("common.somethingWentWrong")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("workspace.keyCreate")}</DialogTitle>
          <DialogDescription>
            {cap > 0 ? t("workspace.keyCapHint", { count: cap }) : t("workspace.keyCreateHint")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {error ? <Alert variant="destructive">{error}</Alert> : null}
          <Input
            label={t("workspace.keyName")}
            placeholder={t("workspace.keyNamePlaceholder")}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <Select
            label={t("workspace.keyExpiry")}
            options={options}
            value={selected}
            onValueChange={setDays}
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            {t("shell.cancel")}
          </Button>
          <Button onClick={() => void create()} disabled={!name.trim()} loading={busy}>
            {t("workspace.keyCreate")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
