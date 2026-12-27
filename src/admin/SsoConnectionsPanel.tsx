import { useState } from "react";
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Input,
  Select,
  SettingsRow,
  SettingsSection,
  Skeleton,
  StickyActionBar,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TagsInput,
  Textarea,
  Toggle,
  toast,
  type SelectOption,
} from "@metap/ui";
import { useTranslation } from "react-i18next";
import { ApiErrorMessage } from "../api/ApiErrorMessage";
import { ApiError } from "../api/client";
import { useRecord } from "../api/records";
import { useCurrentUser } from "../auth/useCurrentUser";
import { ReferenceFieldInput } from "../field/ReferenceFieldInput";
import { ConfirmButton } from "./ConfirmButton";
import { SsoConnectionDomains } from "./SsoConnectionDomains";
import {
  useSsoConnectionActions,
  useSsoConnections,
  type SsoConnection,
  type SsoConnectionInput,
  type SsoConnectionTest,
  type SsoProtocol,
  type SsoScope,
} from "./ssoConnectionsApi";
import { linesFrom, mapFrom, type MapLine } from "./ssoRoleMap";
import { RoleMapEditor } from "./ssoShared";
import type { RoleScope } from "./UserScopedRoles";
import { roleDisplayName, useRoles } from "./userAdminApi";
import { useOwnerStatus } from "./workspaceAdminApi";

const DEFAULT_SCOPES = ["openid", "email", "profile"];
/** The value of the scope picker that means the whole workspace. */
const WHOLE_WORKSPACE = "";

/**
 * The workspace's single sign-on connections (roadmap 133): a list, and one connection's settings
 * and domains. `scopes` are the kinds of scope a connection may belong to (the same the product
 * passes for scoped roles); without them every connection is for the whole workspace. `scope`
 * shows only that scope's connections and creates new ones in it — for a page a scope's admin
 * opens, such as an account's settings.
 */
export function SsoConnectionsPanel({
  scopes = [],
  scope,
}: {
  scopes?: RoleScope[];
  scope?: SsoScope;
}) {
  const { t } = useTranslation();
  const list = useSsoConnections();
  // null: the list; "new": the create form; otherwise the id of the connection shown.
  const [selected, setSelected] = useState<string | null>(null);
  if (list.isLoading) return <Skeleton className="h-72 w-full" />;
  if (list.error) return <ApiErrorMessage error={list.error} />;
  const connections = (list.data ?? []).filter(
    (c) => !scope || (c.scopeType === scope.type && c.scopeId === scope.id),
  );

  if (selected === "new") {
    return (
      <ConnectionEditor
        scopes={scopes}
        fixedScope={scope}
        onBack={() => setSelected(null)}
        onCreated={(c) => setSelected(c.id)}
      />
    );
  }
  const shown = selected ? connections.find((c) => c.id === selected) : undefined;
  if (shown) {
    return (
      <ConnectionEditor
        // Keyed on what the server holds, so a save restarts the form from the stored values.
        key={JSON.stringify(shown)}
        saved={shown}
        scopes={scopes}
        fixedScope={scope}
        onBack={() => setSelected(null)}
      />
    );
  }

  return (
    <SettingsSection
      title={t("workspace.ssoConnTitle")}
      description={t("workspace.ssoConnDescription")}
      actions={
        <Button size="sm" onClick={() => setSelected("new")}>
          {t("workspace.ssoConnAdd")}
        </Button>
      }
    >
      {connections.length === 0 ? (
        <EmptyState
          className="m-4"
          title={t("workspace.ssoConnEmpty")}
          description={t("workspace.ssoConnEmptyHint")}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("workspace.ssoConnName")}</TableHead>
              <TableHead>{t("workspace.ssoConnProtocol")}</TableHead>
              {scopes.length > 0 && !scope ? (
                <TableHead>{t("workspace.ssoConnScope")}</TableHead>
              ) : null}
              <TableHead>{t("workspace.ssoDomains")}</TableHead>
              <TableHead>{t("workspace.ssoConnStatus")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {connections.map((c) => (
              <TableRow key={c.id}>
                <TableCell>
                  <Button variant="link" className="h-auto p-0" onClick={() => setSelected(c.id)}>
                    {c.name}
                  </Button>
                </TableCell>
                <TableCell>{protocolLabel(c.protocol, t)}</TableCell>
                {scopes.length > 0 && !scope ? (
                  <TableCell>
                    <ScopeName connection={c} scopes={scopes} />
                  </TableCell>
                ) : null}
                <TableCell>
                  <DomainSummary connection={c} />
                </TableCell>
                <TableCell>
                  <StatusBadges connection={c} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </SettingsSection>
  );
}

type TFn = (key: string, options?: Record<string, unknown>) => string;

function protocolLabel(protocol: SsoProtocol, t: TFn) {
  return protocol === "saml" ? t("workspace.ssoProtocolSaml") : t("workspace.ssoProtocolOidc");
}

function StatusBadges({ connection }: { connection: SsoConnection }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap gap-1">
      <Badge variant={connection.enabled ? "success-soft" : "outline"}>
        {connection.enabled ? t("workspace.ssoOn") : t("workspace.ssoOff")}
      </Badge>
      {connection.enforced ? <Badge variant="outline">{t("workspace.ssoEnforced")}</Badge> : null}
    </div>
  );
}

function DomainSummary({ connection }: { connection: SsoConnection }) {
  const { t } = useTranslation();
  if (connection.domains.length === 0) return <span className="text-muted-foreground">—</span>;
  const pending = connection.domains.filter((d) => d.status !== "verified").length;
  return (
    <span>
      {connection.domains.map((d) => d.domain).join(", ")}
      {pending > 0 ? (
        <span className="ml-2 text-xs text-muted-foreground">
          {t("workspace.ssoConnDomainsPending", { count: pending })}
        </span>
      ) : null}
    </span>
  );
}

/** "Whole workspace", or the scope's kind and the name of its record. */
function ScopeName({ connection, scopes }: { connection: SsoConnection; scopes: RoleScope[] }) {
  const { t } = useTranslation();
  const kind = scopes.find((s) => s.type === connection.scopeType);
  const { data: record } = useRecord(kind?.entity ?? "", kind ? connection.scopeId : undefined);
  if (!connection.scopeType) return <>{t("workspace.ssoConnWholeWorkspace")}</>;
  const name = kind ? record?.data[kind.displayField] : undefined;
  return (
    <>
      {kind?.label ?? connection.scopeType}: {typeof name === "string" ? name : connection.scopeId}
    </>
  );
}

// --- One connection ---------------------------------------------------------------------------

type Draft = {
  name: string;
  protocol: SsoProtocol;
  scopeType: string;
  scopeId: string;
  enabled: boolean;
  enforced: boolean;
  defaultRole: string;
  postLoginRedirect: string;
  roleClaim: string;
  lines: MapLine[];
  issuerUrl: string;
  clientId: string;
  clientSecret: string;
  oidcScopes: string[];
  idpMetadataUrl: string;
  idpMetadataXml: string;
  emailAttribute: string;
  nameIdFormat: string;
};

function draftFrom(c: SsoConnection | undefined, fixedScope: SsoScope | undefined): Draft {
  return {
    name: c?.name ?? "",
    protocol: c?.protocol ?? "oidc",
    scopeType: c?.scopeType ?? fixedScope?.type ?? WHOLE_WORKSPACE,
    scopeId: c?.scopeId ?? fixedScope?.id ?? "",
    enabled: c ? c.enabled : true,
    enforced: c?.enforced ?? false,
    defaultRole: c?.defaultRole ?? "",
    postLoginRedirect: c?.postLoginRedirect ?? "",
    roleClaim: c?.roleClaim ?? "",
    lines: linesFrom(c?.roleMap ?? {}),
    issuerUrl: c?.oidc?.issuerUrl ?? "",
    clientId: c?.oidc?.clientId ?? "",
    clientSecret: "",
    oidcScopes: c?.oidc?.scopes.length ? c.oidc.scopes : DEFAULT_SCOPES,
    idpMetadataUrl: c?.saml?.idpMetadataUrl ?? "",
    idpMetadataXml: "",
    emailAttribute: c?.saml?.emailAttribute ?? "",
    nameIdFormat: c?.saml?.nameIdFormat || "emailAddress",
  };
}

function inputFrom(d: Draft): SsoConnectionInput {
  const xml = d.idpMetadataXml.trim();
  return {
    name: d.name.trim(),
    protocol: d.protocol,
    scopeType: d.scopeType || undefined,
    scopeId: d.scopeType ? d.scopeId : undefined,
    enabled: d.enabled,
    enforced: d.enabled && d.enforced,
    defaultRole: d.defaultRole,
    postLoginRedirect: d.postLoginRedirect.trim(),
    roleClaim: d.roleClaim.trim(),
    roleMap: mapFrom(d.lines),
    oidc:
      d.protocol === "oidc"
        ? {
            issuerUrl: d.issuerUrl.trim(),
            clientId: d.clientId.trim(),
            clientSecret: d.clientSecret,
            scopes: d.oidcScopes,
          }
        : undefined,
    saml:
      d.protocol === "saml"
        ? {
            // Pasted XML wins; otherwise the URL is (re)fetched; neither keeps what is stored.
            idpMetadataXml: xml || undefined,
            idpMetadataUrl: xml ? undefined : d.idpMetadataUrl.trim() || undefined,
            emailAttribute: d.emailAttribute.trim(),
            nameIdFormat: d.nameIdFormat,
          }
        : undefined,
  };
}

function ConnectionEditor({
  saved,
  scopes,
  fixedScope,
  onBack,
  onCreated,
}: {
  /** Absent while the connection is being created. */
  saved?: SsoConnection;
  scopes: RoleScope[];
  fixedScope?: SsoScope;
  onBack: () => void;
  onCreated?: (c: SsoConnection) => void;
}) {
  const { t } = useTranslation();
  const actions = useSsoConnectionActions();
  const { data: roles } = useRoles();
  const owner = useOwnerStatus();
  const { data: me } = useCurrentUser();
  const isOwner = !!me?.userId && me.userId === owner.data?.ownerMemberId;
  const initial = draftFrom(saved, fixedScope);
  const [draft, setDraft] = useState<Draft>(initial);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [test, setTest] = useState<SsoConnectionTest | null>(null);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const creating = !saved;
  const kind = scopes.find((s) => s.type === draft.scopeType);

  // A connection never hands out admin; a scope's connection only the roles offered in it.
  const roleChoices: SelectOption[] = (roles ?? [])
    .filter((r) => r.name !== "admin" && r.name !== "platform_admin")
    .filter((r) => !kind?.roles || kind.roles.includes(r.name))
    .map((r) => ({ value: r.name, label: roleDisplayName(r) }));

  const needsSecret =
    draft.protocol === "oidc" && !saved?.oidc?.hasClientSecret && !draft.clientSecret;
  const hasMetadata =
    !!saved?.saml || !!draft.idpMetadataUrl.trim() || !!draft.idpMetadataXml.trim();
  const canSave =
    !!draft.name.trim() &&
    (!draft.scopeType || !!draft.scopeId) &&
    (draft.protocol === "oidc"
      ? !!draft.issuerUrl.trim() && !!draft.clientId.trim() && !needsSecret
      : hasMetadata);
  const dirty = creating || JSON.stringify(draft) !== JSON.stringify(initial);

  function fail(err: unknown) {
    if (err instanceof ApiError && err.fieldErrors) setFieldErrors(err.fieldErrors);
    setError(
      err instanceof ApiError && err.code === "sso_connection_limit"
        ? t("workspace.ssoConnLimit")
        : err instanceof Error
          ? err.message
          : t("common.somethingWentWrong"),
    );
  }

  async function save() {
    setBusy("save");
    setError(null);
    setFieldErrors({});
    try {
      if (saved) {
        await actions.update(saved.id, inputFrom(draft));
        toast(t("workspace.ssoSaved"));
      } else {
        const created = await actions.create(inputFrom(draft));
        toast(t("workspace.ssoConnCreated"));
        onCreated?.(created);
      }
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!saved) return;
    setBusy("remove");
    setError(null);
    try {
      await actions.remove(saved.id);
      toast(t("workspace.ssoRemoved"));
      onBack();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  async function runTest() {
    if (!saved) return;
    setBusy("test");
    setTest(null);
    try {
      setTest(await actions.test(saved.id));
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button size="sm" variant="ghost" onClick={onBack}>
          ← {t("workspace.ssoConnBack")}
        </Button>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {test ? (
        <Alert variant={test.ok ? "default" : "destructive"}>
          {test.ok
            ? t("workspace.ssoConnTestOk")
            : (test.problem ?? t("common.somethingWentWrong"))}
        </Alert>
      ) : null}

      <SettingsSection
        title={saved ? saved.name : t("workspace.ssoConnNew")}
        description={t("workspace.ssoDescription")}
        actions={
          saved ? (
            <>
              <StatusBadges connection={saved} />
              <Button
                size="sm"
                variant="outline"
                loading={busy === "test"}
                onClick={() => void runTest()}
              >
                {t("workspace.ssoConnTest")}
              </Button>
              <ConfirmButton
                label={t("workspace.ssoConnRemove")}
                description={t("workspace.ssoConnRemoveConfirm")}
                destructive
                busy={busy === "remove"}
                onConfirm={() => void remove()}
              />
            </>
          ) : null
        }
      >
        <SettingsRow label={t("workspace.ssoConnName")} controlWidth="wide">
          <Input
            className="w-full"
            aria-label={t("workspace.ssoConnName")}
            placeholder="Okta"
            error={fieldErrors.name?.[0]}
            value={draft.name}
            onChange={(e) => set({ name: e.currentTarget.value })}
          />
        </SettingsRow>
        <SettingsRow
          label={t("workspace.ssoConnProtocol")}
          description={creating ? undefined : t("workspace.ssoConnFixed")}
        >
          <div className="w-56">
            <Select
              aria-label={t("workspace.ssoConnProtocol")}
              disabled={!creating}
              options={[
                { value: "oidc", label: t("workspace.ssoProtocolOidc") },
                { value: "saml", label: t("workspace.ssoProtocolSaml") },
              ]}
              value={draft.protocol}
              onValueChange={(protocol) => set({ protocol: protocol as SsoProtocol })}
            />
          </div>
        </SettingsRow>
        {scopes.length > 0 && !fixedScope ? (
          <ScopeRow draft={draft} set={set} scopes={scopes} creating={creating} />
        ) : null}
      </SettingsSection>

      {draft.protocol === "oidc" ? (
        <OidcSection draft={draft} set={set} saved={saved} fieldErrors={fieldErrors} />
      ) : (
        <SamlSection draft={draft} set={set} saved={saved} fieldErrors={fieldErrors} />
      )}

      <SettingsSection title={t("workspace.ssoRules")}>
        <SettingsRow
          label={t("workspace.ssoDefaultRole")}
          description={t("workspace.ssoDefaultRoleHint")}
        >
          <div className="w-56">
            <Select
              aria-label={t("workspace.ssoDefaultRole")}
              placeholder={t("workspace.ssoNoRole")}
              options={roleChoices}
              value={draft.defaultRole || undefined}
              onValueChange={(defaultRole) => set({ defaultRole })}
            />
          </div>
        </SettingsRow>
        <SettingsRow
          label={
            draft.protocol === "saml"
              ? t("workspace.samlRoleAttribute")
              : t("workspace.ssoRoleClaim")
          }
          description={
            draft.protocol === "saml"
              ? t("workspace.samlRoleAttributeHint")
              : t("workspace.ssoRoleClaimHint")
          }
          controlWidth="wide"
        >
          <Input
            className="w-full"
            aria-label={t("workspace.ssoRoleClaim")}
            placeholder="groups"
            error={fieldErrors.roleClaim?.[0]}
            value={draft.roleClaim}
            onChange={(e) => set({ roleClaim: e.currentTarget.value })}
          />
        </SettingsRow>
        <RoleMapEditor
          lines={draft.lines}
          onChange={(lines) => set({ lines })}
          roles={roleChoices}
          error={fieldErrors.roleMap?.[0]}
        />
        <SettingsRow
          label={t("workspace.ssoPostLogin")}
          description={t("workspace.ssoPostLoginHint")}
          controlWidth="wide"
        >
          <Input
            className="w-full"
            aria-label={t("workspace.ssoPostLogin")}
            error={fieldErrors.postLoginRedirect?.[0]}
            value={draft.postLoginRedirect}
            onChange={(e) => set({ postLoginRedirect: e.currentTarget.value })}
          />
        </SettingsRow>
        <SettingsRow label={t("workspace.ssoEnabled")} description={t("workspace.ssoEnabledHint")}>
          <Toggle
            checked={draft.enabled}
            onCheckedChange={(enabled) => set({ enabled, enforced: enabled && draft.enforced })}
            aria-label={t("workspace.ssoEnabled")}
          />
        </SettingsRow>
        <SettingsRow
          label={t("workspace.ssoEnforced")}
          description={
            isOwner ? t("workspace.ssoConnEnforcedHint") : t("workspace.ssoEnforcedOwnerOnly")
          }
          meta={
            draft.enforced && !saved?.enforced ? (
              <span className="text-destructive">{t("workspace.ssoEnforcedWarning")}</span>
            ) : null
          }
        >
          <Toggle
            checked={draft.enforced}
            disabled={!draft.enabled || (!isOwner && !saved?.enforced)}
            onCheckedChange={(enforced) => set({ enforced })}
            aria-label={t("workspace.ssoEnforced")}
          />
        </SettingsRow>
      </SettingsSection>

      {saved ? (
        <SsoConnectionDomains connection={saved} />
      ) : (
        <p className="text-sm text-muted-foreground">{t("workspace.ssoConnDomainsAfter")}</p>
      )}

      <StickyActionBar
        visible={dirty}
        message={canSave ? t("workspace.ssoUnsaved") : t("workspace.ssoConnIncomplete")}
      >
        <Button size="sm" variant="ghost" onClick={() => (creating ? onBack() : setDraft(initial))}>
          {creating ? t("common.cancel") : t("workspace.discard")}
        </Button>
        <Button size="sm" onClick={() => void save()} loading={busy === "save"} disabled={!canSave}>
          {creating ? t("workspace.ssoConnect") : t("workspace.save")}
        </Button>
      </StickyActionBar>
    </div>
  );
}

type SectionProps = {
  draft: Draft;
  set: (patch: Partial<Draft>) => void;
  saved?: SsoConnection;
  fieldErrors: Record<string, string[]>;
};

/** Whole workspace, or one record of a kind of scope. Fixed once the connection exists. */
function ScopeRow({
  draft,
  set,
  scopes,
  creating,
}: {
  draft: Draft;
  set: (patch: Partial<Draft>) => void;
  scopes: RoleScope[];
  creating: boolean;
}) {
  const { t } = useTranslation();
  const kind = scopes.find((s) => s.type === draft.scopeType);
  return (
    <SettingsRow
      label={t("workspace.ssoConnScope")}
      description={creating ? t("workspace.ssoConnScopeHint") : t("workspace.ssoConnFixed")}
      controlWidth="wide"
    >
      <div className="flex w-full flex-col gap-2">
        <Select
          aria-label={t("workspace.ssoConnScope")}
          disabled={!creating}
          options={[
            { value: "workspace", label: t("workspace.ssoConnWholeWorkspace") },
            ...scopes.map((s) => ({ value: s.type, label: s.label })),
          ]}
          // The picker cannot hold an empty value: "workspace" stands for none.
          value={draft.scopeType || "workspace"}
          onValueChange={(v) =>
            set({
              scopeType: v === "workspace" ? WHOLE_WORKSPACE : v,
              scopeId: "",
              defaultRole: "",
            })
          }
        />
        {kind ? (
          <ReferenceFieldInput
            key={kind.type}
            disabled={!creating}
            field={{
              name: kind.type,
              label: kind.label,
              kind: "reference",
              refEntity: kind.entity,
              refDisplayField: kind.displayField,
            }}
            value={draft.scopeId || undefined}
            onChange={(id) => set({ scopeId: typeof id === "string" ? id : "" })}
          />
        ) : null}
      </div>
    </SettingsRow>
  );
}

function CopyValue({ value }: { value: string }) {
  const { t } = useTranslation();
  return (
    <>
      <code className="min-w-0 flex-1 select-all truncate rounded-md border border-border bg-muted/40 px-2 py-2 text-xs">
        {value || "—"}
      </code>
      {value ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void navigator.clipboard
              .writeText(value)
              .then(() => toast(t("workspace.ssoRedirectCopied")))
          }
        >
          {t("admin.users.copy")}
        </Button>
      ) : null}
    </>
  );
}

function OidcSection({ draft, set, saved, fieldErrors }: SectionProps) {
  const { t } = useTranslation();
  return (
    <SettingsSection title={t("workspace.ssoConnection")}>
      {saved?.oidc ? (
        <SettingsRow
          label={t("workspace.ssoRedirectUri")}
          description={t("workspace.ssoRedirectUriHint")}
          controlWidth="wide"
        >
          <CopyValue value={saved.oidc.redirectUri} />
        </SettingsRow>
      ) : null}
      <SettingsRow
        label={t("workspace.ssoIssuer")}
        description={t("workspace.ssoIssuerHint")}
        controlWidth="wide"
      >
        <Input
          className="w-full"
          aria-label={t("workspace.ssoIssuer")}
          placeholder="https://login.example.com/realms/acme"
          error={fieldErrors.issuerUrl?.[0]}
          value={draft.issuerUrl}
          onChange={(e) => set({ issuerUrl: e.currentTarget.value })}
        />
      </SettingsRow>
      <SettingsRow label={t("workspace.ssoClient")} controlWidth="wide">
        <div className="grid w-full gap-2 sm:grid-cols-2">
          <Input
            aria-label={t("workspace.ssoClientId")}
            placeholder={t("workspace.ssoClientId")}
            error={fieldErrors.clientId?.[0]}
            value={draft.clientId}
            onChange={(e) => set({ clientId: e.currentTarget.value })}
          />
          <Input
            aria-label={t("workspace.ssoClientSecret")}
            type="password"
            autoComplete="new-password"
            placeholder={
              saved?.oidc?.hasClientSecret
                ? t("workspace.ssoSecretKept")
                : t("workspace.ssoClientSecret")
            }
            error={fieldErrors.clientSecret?.[0]}
            value={draft.clientSecret}
            onChange={(e) => set({ clientSecret: e.currentTarget.value })}
          />
        </div>
      </SettingsRow>
      <SettingsRow label={t("workspace.ssoScopes")} controlWidth="wide">
        <TagsInput
          className="w-full"
          value={draft.oidcScopes}
          onChange={(oidcScopes) => set({ oidcScopes })}
          suggestions={DEFAULT_SCOPES}
        />
      </SettingsRow>
    </SettingsSection>
  );
}

function SamlSection({ draft, set, saved, fieldErrors }: SectionProps) {
  const { t } = useTranslation();
  const register: [string, string][] = saved?.saml
    ? [
        [t("workspace.samlEntityId"), saved.saml.entityId],
        [t("workspace.samlAcsUrl"), saved.saml.acsUrl],
        [t("workspace.samlMetadataUrl"), saved.saml.metadataUrl],
      ]
    : [];
  return (
    <SettingsSection title={t("workspace.samlConnection")}>
      {saved?.saml ? (
        <>
          <SettingsRow
            label={t("workspace.samlRegister")}
            description={t("workspace.samlRegisterHint")}
            controlWidth="wide"
          >
            <dl className="grid w-full grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
              {register.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="break-all font-mono">{value}</dd>
                </div>
              ))}
            </dl>
          </SettingsRow>
          <SettingsRow label={t("workspace.samlProvider")} controlWidth="wide">
            <dl className="grid w-full grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted-foreground">{t("workspace.samlIdpEntityId")}</dt>
              <dd className="break-all font-mono">{saved.saml.idpEntityId || "—"}</dd>
              <dt className="text-muted-foreground">{t("workspace.samlIdpSsoUrl")}</dt>
              <dd className="break-all font-mono">{saved.saml.idpSsoUrl || "—"}</dd>
            </dl>
          </SettingsRow>
        </>
      ) : null}
      <SettingsRow
        label={t("workspace.samlMetadataFromUrl")}
        description={t("workspace.samlMetadataHint")}
        controlWidth="wide"
      >
        <Input
          className="w-full"
          aria-label={t("workspace.samlMetadataFromUrl")}
          placeholder="https://idp.example.com/metadata"
          error={fieldErrors.idpMetadataUrl?.[0]}
          value={draft.idpMetadataUrl}
          onChange={(e) => set({ idpMetadataUrl: e.currentTarget.value })}
        />
      </SettingsRow>
      <SettingsRow
        label={t("workspace.samlMetadataXml")}
        description={saved?.saml ? t("workspace.samlMetadataKept") : undefined}
        controlWidth="wide"
      >
        <Textarea
          className="w-full font-mono text-xs"
          rows={4}
          aria-label={t("workspace.samlMetadataXml")}
          error={fieldErrors.idpMetadataXml?.[0]}
          value={draft.idpMetadataXml}
          onChange={(e) => set({ idpMetadataXml: e.currentTarget.value })}
        />
      </SettingsRow>
      <SettingsRow label={t("workspace.ssoConnNameIdFormat")}>
        <div className="w-56">
          <Select
            aria-label={t("workspace.ssoConnNameIdFormat")}
            options={[
              { value: "emailAddress", label: t("workspace.ssoConnNameIdEmail") },
              { value: "persistent", label: t("workspace.ssoConnNameIdPersistent") },
            ]}
            value={draft.nameIdFormat}
            onValueChange={(nameIdFormat) => set({ nameIdFormat })}
          />
        </div>
      </SettingsRow>
      <SettingsRow
        label={t("workspace.samlEmailAttribute")}
        description={
          draft.nameIdFormat === "persistent"
            ? t("workspace.ssoConnEmailAttributeRequired")
            : t("workspace.samlEmailAttributeHint")
        }
        controlWidth="wide"
      >
        <Input
          className="w-full"
          aria-label={t("workspace.samlEmailAttribute")}
          error={fieldErrors.emailAttribute?.[0]}
          value={draft.emailAttribute}
          onChange={(e) => set({ emailAttribute: e.currentTarget.value })}
        />
      </SettingsRow>
    </SettingsSection>
  );
}
