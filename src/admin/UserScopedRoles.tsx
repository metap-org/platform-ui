import { useState } from "react";
import { Button, MultiSelect, SettingsRow, SettingsSection, toast } from "@metap/ui";
import { useTranslation } from "react-i18next";
import { useRecord } from "../api/records";
import { ReferenceFieldInput } from "../field/ReferenceFieldInput";
import {
  useRoles,
  useUserAdminActions,
  type AdminRole,
  type AdminUserRow,
  type ScopedRole,
} from "./userAdminApi";
import { roleOptions, useActionError } from "./userAdminShared";

/** A kind of scope a role can be limited to. The product names it: this package knows no entity. */
export type RoleScope = {
  /** The scope type its entities declare (`metadata.ScopeSelf("store")`). */
  type: string;
  /** The entity whose records are the scopes, and the field that names one. */
  entity: string;
  displayField: string;
  /** What to call it: the section's title and the picker's label ("Roles in a store", "Store"). */
  title: string;
  label: string;
  description?: string;
  /** The roles offered. Leave out the ones meant for the whole workspace; all when unset. */
  roles?: string[];
};

/** The member's roles in single records of one scope, each saved on its own. */
export function UserScopedRoles({ user, scope }: { user: AdminUserRow; scope: RoleScope }) {
  const { data: roles } = useRoles();
  // Picked to be given a role; it moves to the saved ones once it has one.
  const [added, setAdded] = useState<string[]>([]);
  const held = user.scopedRoles.filter((r) => r.scopeType === scope.type);
  const ids = [...new Set([...held.map((r) => r.scopeId), ...added])];
  const offered = (roles ?? []).filter((r) => !scope.roles || scope.roles.includes(r.name));

  return (
    <SettingsSection title={scope.title} description={scope.description}>
      {ids.map((id) => (
        <ScopeRow
          key={id}
          userId={user.id}
          scope={scope}
          scopeId={id}
          held={held.filter((r) => r.scopeId === id).map((r) => r.role)}
          offered={offered}
          onDone={() => setAdded((all) => all.filter((other) => other !== id))}
        />
      ))}
      <div className="px-4 py-3">
        {/* A new key after each pick: an empty search for the next one. */}
        <ReferenceFieldInput
          key={ids.join()}
          field={{
            name: scope.type,
            label: scope.label,
            kind: "reference",
            refEntity: scope.entity,
            refDisplayField: scope.displayField,
          }}
          value={undefined}
          onChange={(id) => {
            if (typeof id === "string") setAdded((all) => (all.includes(id) ? all : [...all, id]));
          }}
        />
      </div>
    </SettingsSection>
  );
}

function ScopeRow({
  userId,
  scope,
  scopeId,
  held,
  offered,
  onDone,
}: {
  userId: string;
  scope: RoleScope;
  scopeId: string;
  held: string[];
  offered: AdminRole[];
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const { data: record } = useRecord(scope.entity, scopeId);
  const { assignScopedRole, revokeScopedRole } = useUserAdminActions();
  const describe = useActionError();
  // Unsaved picks; null shows the saved roles.
  const [draft, setDraft] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const picked = draft ?? held;
  const changed = picked.length !== held.length || picked.some((r) => !held.includes(r));
  const isNew = held.length === 0;
  const name = record?.data[scope.displayField];
  const label = typeof name === "string" ? name : scopeId;

  // A role held here that is no longer offered stays visible, so it can be taken away.
  const options = roleOptions(offered);
  for (const role of held) {
    if (!options.some((o) => o.value === role)) options.push({ value: role, label: role });
  }

  async function save() {
    const grant = (role: string): ScopedRole => ({ role, scopeType: scope.type, scopeId });
    setBusy(true);
    try {
      for (const r of picked) if (!held.includes(r)) await assignScopedRole(userId, grant(r));
      for (const r of held) if (!picked.includes(r)) await revokeScopedRole(userId, grant(r));
      setDraft(null);
      onDone();
      toast(t("admin.users.rolesSaved"));
    } catch (err) {
      toast(describe(err), { variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsRow label={label} controlWidth="wide">
      <div>
        <MultiSelect
          placeholder={t("admin.users.rolesPlaceholder")}
          options={options}
          value={picked}
          onChange={setDraft}
        />
      </div>
      {changed || isNew ? (
        <>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setDraft(null);
              onDone();
            }}
          >
            {t("admin.users.cancelEdit")}
          </Button>
          <Button size="sm" loading={busy} disabled={!changed} onClick={() => void save()}>
            {t("admin.users.save")}
          </Button>
        </>
      ) : null}
    </SettingsRow>
  );
}
