import { useState } from "react";
import {
  Alert,
  Button,
  NumberInput,
  SettingsRow,
  SettingsSection,
  Skeleton,
  StickyActionBar,
  Textarea,
  Toggle,
  toast,
} from "@metap/ui";
import { useTranslation } from "react-i18next";
import { ApiErrorMessage } from "../api/ApiErrorMessage";
import {
  SECURITY_KEYS,
  SECURITY_LIMITS,
  useTenantConfig,
  useTenantConfigActions,
  type ConfigItem,
  AAGUID_PATTERN,
  MAX_ALLOWED_AAGUIDS,
} from "./workspaceAdminApi";
import { errorText } from "./workspaceErrorText";

// --- Security ---------------------------------------------------------------------------------

type SecurityDraft = {
  requireMfa: boolean;
  passwordMinLength: number;
  sessionTtlMinutes: number;
  apiKeyMaxLifetimeDays: number;
  webauthnEnabled: boolean;
  passkeyLoginEnabled: boolean;
  webauthnAllowSyncedKeys: boolean;
  /** One AAGUID per line, as typed; parsed and checked on save. */
  allowedAaguids: string;
};

/** The AAGUIDs typed one per line (blank lines dropped, lower-cased), and the first that is not one. */
function parseAaguids(text: string): { list: string[]; invalid: string | null } {
  const list = text
    .split(/[\s,]+/)
    .map((line) => line.trim().toLowerCase())
    .filter(Boolean);
  return {
    list,
    invalid: list.find((id) => !AAGUID_PATTERN.test(id)) ?? null,
  };
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

function readDraft(items: ConfigItem[]): SecurityDraft {
  const value = (key: string) => items.find((item) => item.key === key)?.value;
  return {
    requireMfa: value(SECURITY_KEYS.requireMfa) === true,
    passwordMinLength: Number(value(SECURITY_KEYS.passwordMinLength) ?? 8),
    sessionTtlMinutes: Math.round(Number(value(SECURITY_KEYS.sessionTtlSeconds) ?? 3600) / 60),
    apiKeyMaxLifetimeDays: Number(value(SECURITY_KEYS.apiKeyMaxLifetimeDays) ?? 0),
    // Absent or anything but false reads as on: these default to true on the backend.
    webauthnEnabled: value(SECURITY_KEYS.webauthnEnabled) !== false,
    passkeyLoginEnabled: value(SECURITY_KEYS.passkeyLoginEnabled) !== false,
    webauthnAllowSyncedKeys: value(SECURITY_KEYS.webauthnAllowSyncedKeys) !== false,
    allowedAaguids: (() => {
      const raw = value(SECURITY_KEYS.webauthnAllowedAaguids);
      return Array.isArray(raw) ? raw.map(String).join("\n") : "";
    })(),
  };
}

export function WorkspaceSecurityTab() {
  const config = useTenantConfig();
  if (config.isLoading) return <Skeleton className="h-64 w-full" />;
  if (config.error) return <ApiErrorMessage error={config.error} />;
  const items = config.data ?? [];
  // Keyed on the saved values: after a save (or a reset) the form starts again from what the
  // server now holds, with no effect copying props into state.
  const saved = readDraft(items);
  return <SecurityForm key={JSON.stringify(saved)} items={items} saved={saved} />;
}

function SecurityForm({ items, saved }: { items: ConfigItem[]; saved: SecurityDraft }) {
  const { t } = useTranslation();
  const actions = useTenantConfigActions();
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const overridden = (key: string) => items.find((item) => item.key === key)?.overridden ?? false;

  const changes: [string, unknown][] = [];
  if (draft.requireMfa !== saved.requireMfa)
    changes.push([SECURITY_KEYS.requireMfa, draft.requireMfa]);
  if (draft.passwordMinLength !== saved.passwordMinLength)
    changes.push([SECURITY_KEYS.passwordMinLength, draft.passwordMinLength]);
  if (draft.sessionTtlMinutes !== saved.sessionTtlMinutes)
    changes.push([SECURITY_KEYS.sessionTtlSeconds, draft.sessionTtlMinutes * 60]);
  if (draft.apiKeyMaxLifetimeDays !== saved.apiKeyMaxLifetimeDays)
    changes.push([SECURITY_KEYS.apiKeyMaxLifetimeDays, draft.apiKeyMaxLifetimeDays]);
  if (draft.webauthnEnabled !== saved.webauthnEnabled)
    changes.push([SECURITY_KEYS.webauthnEnabled, draft.webauthnEnabled]);
  if (draft.passkeyLoginEnabled !== saved.passkeyLoginEnabled)
    changes.push([SECURITY_KEYS.passkeyLoginEnabled, draft.passkeyLoginEnabled]);
  if (draft.webauthnAllowSyncedKeys !== saved.webauthnAllowSyncedKeys)
    changes.push([SECURITY_KEYS.webauthnAllowSyncedKeys, draft.webauthnAllowSyncedKeys]);
  const aaguids = parseAaguids(draft.allowedAaguids);
  const savedAaguids = parseAaguids(saved.allowedAaguids);
  if (!sameList(aaguids.list, savedAaguids.list))
    changes.push([SECURITY_KEYS.webauthnAllowedAaguids, aaguids.list]);
  const aaguidError = aaguids.invalid
    ? t("workspace.aaguidInvalid", { value: aaguids.invalid })
    : aaguids.list.length > MAX_ALLOWED_AAGUIDS
      ? t("workspace.aaguidTooMany", { max: MAX_ALLOWED_AAGUIDS })
      : null;

  async function save() {
    if (aaguidError) {
      setError(aaguidError);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      for (const [key, value] of changes) await actions.set(key, value);
      toast(t("workspace.securitySaved"));
    } catch (err) {
      setError(errorText(err, t("common.somethingWentWrong")));
    } finally {
      setSaving(false);
    }
  }

  // Whether the key is at its default, or a link back to it.
  function defaultHint(configKey: string) {
    if (!overridden(configKey)) {
      return <span className="text-xs text-muted-foreground">{t("workspace.usingDefault")}</span>;
    }
    return (
      <Button
        variant="link"
        size="inline"
        onClick={() =>
          void actions
            .reset(configKey)
            .catch((err: unknown) => setError(errorText(err, t("common.somethingWentWrong"))))
        }
      >
        {t("workspace.resetToDefault")}
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <SettingsSection
        title={t("workspace.signInTitle")}
        description={t("workspace.signInDescription")}
      >
        <SettingsRow
          label={t("workspace.requireMfa")}
          description={t("workspace.requireMfaHint")}
          meta={defaultHint(SECURITY_KEYS.requireMfa)}
        >
          <Toggle
            checked={draft.requireMfa}
            onCheckedChange={(requireMfa) => setDraft({ ...draft, requireMfa })}
            aria-label={t("workspace.requireMfa")}
          />
        </SettingsRow>
        <SettingsRow
          label={t("workspace.passwordMinLength")}
          description={t("workspace.passwordMinLengthHint")}
          meta={defaultHint(SECURITY_KEYS.passwordMinLength)}
        >
          <NumberInput
            className="w-28"
            aria-label={t("workspace.passwordMinLength")}
            min={SECURITY_LIMITS.passwordMinLength.min}
            max={SECURITY_LIMITS.passwordMinLength.max}
            value={draft.passwordMinLength}
            onChange={(passwordMinLength) => setDraft({ ...draft, passwordMinLength })}
          />
        </SettingsRow>
        <SettingsRow
          label={t("workspace.sessionTtl")}
          description={t("workspace.sessionTtlHint")}
          meta={defaultHint(SECURITY_KEYS.sessionTtlSeconds)}
        >
          <NumberInput
            className="w-28"
            aria-label={t("workspace.sessionTtl")}
            min={SECURITY_LIMITS.sessionTtlMinutes.min}
            max={SECURITY_LIMITS.sessionTtlMinutes.max}
            value={draft.sessionTtlMinutes}
            onChange={(sessionTtlMinutes) => setDraft({ ...draft, sessionTtlMinutes })}
          />
        </SettingsRow>
      </SettingsSection>
      <SettingsSection
        title={t("workspace.apiKeysTitle")}
        description={t("workspace.apiKeysDescription")}
      >
        <SettingsRow
          label={t("workspace.apiKeyMaxLifetime")}
          description={t("workspace.apiKeyMaxLifetimeHint")}
          meta={defaultHint(SECURITY_KEYS.apiKeyMaxLifetimeDays)}
        >
          <NumberInput
            className="w-28"
            aria-label={t("workspace.apiKeyMaxLifetime")}
            min={SECURITY_LIMITS.apiKeyMaxLifetimeDays.min}
            max={SECURITY_LIMITS.apiKeyMaxLifetimeDays.max}
            value={draft.apiKeyMaxLifetimeDays}
            onChange={(apiKeyMaxLifetimeDays) => setDraft({ ...draft, apiKeyMaxLifetimeDays })}
          />
        </SettingsRow>
      </SettingsSection>
      <SettingsSection
        title={t("workspace.securityKeysTitle")}
        description={t("workspace.securityKeysDescription")}
      >
        <SettingsRow
          label={t("workspace.webauthnEnabled")}
          description={t("workspace.webauthnEnabledHint")}
          meta={defaultHint(SECURITY_KEYS.webauthnEnabled)}
        >
          <Toggle
            checked={draft.webauthnEnabled}
            onCheckedChange={(webauthnEnabled) => setDraft({ ...draft, webauthnEnabled })}
            aria-label={t("workspace.webauthnEnabled")}
          />
        </SettingsRow>
        <SettingsRow
          label={t("workspace.passkeyLoginEnabled")}
          description={t("workspace.passkeyLoginEnabledHint")}
          meta={defaultHint(SECURITY_KEYS.passkeyLoginEnabled)}
        >
          <Toggle
            checked={draft.passkeyLoginEnabled}
            disabled={!draft.webauthnEnabled}
            onCheckedChange={(passkeyLoginEnabled) => setDraft({ ...draft, passkeyLoginEnabled })}
            aria-label={t("workspace.passkeyLoginEnabled")}
          />
        </SettingsRow>
        <SettingsRow
          label={t("workspace.allowSyncedKeys")}
          description={t("workspace.allowSyncedKeysHint")}
          meta={defaultHint(SECURITY_KEYS.webauthnAllowSyncedKeys)}
        >
          <Toggle
            checked={draft.webauthnAllowSyncedKeys}
            disabled={!draft.webauthnEnabled}
            onCheckedChange={(webauthnAllowSyncedKeys) =>
              setDraft({ ...draft, webauthnAllowSyncedKeys })
            }
            aria-label={t("workspace.allowSyncedKeys")}
          />
        </SettingsRow>
        <SettingsRow
          label={t("workspace.allowedAaguids")}
          description={t("workspace.allowedAaguidsHint")}
          meta={defaultHint(SECURITY_KEYS.webauthnAllowedAaguids)}
        >
          <div className="flex w-80 max-w-full flex-col gap-1">
            <Textarea
              rows={4}
              className="font-mono text-xs"
              aria-label={t("workspace.allowedAaguids")}
              aria-invalid={aaguidError ? true : undefined}
              placeholder="ee882879-721c-4913-9775-3dfcce97072a"
              disabled={!draft.webauthnEnabled}
              value={draft.allowedAaguids}
              onChange={(e) => setDraft({ ...draft, allowedAaguids: e.target.value })}
            />
            {aaguidError ? <span className="text-xs text-destructive">{aaguidError}</span> : null}
          </div>
        </SettingsRow>
      </SettingsSection>
      <StickyActionBar
        visible={changes.length > 0}
        message={t("workspace.unsavedChanges", { count: changes.length })}
      >
        <Button size="sm" variant="ghost" onClick={() => setDraft(saved)}>
          {t("workspace.discard")}
        </Button>
        <Button size="sm" onClick={() => void save()} loading={saving}>
          {t("workspace.save")}
        </Button>
      </StickyActionBar>
    </div>
  );
}
