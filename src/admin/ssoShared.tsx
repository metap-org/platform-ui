import { Button, Input, Select, SettingsRow, type SelectOption } from "@metap/ui";
import { useTranslation } from "react-i18next";
import { type MapLine } from "./ssoRoleMap";

/** The group-to-role rows of a single sign-on connection. `roles` are the roles a connection may
 *  hand out (never admin). */
export function RoleMapEditor({
  lines,
  onChange,
  roles,
  error,
}: {
  lines: MapLine[];
  onChange: (next: MapLine[]) => void;
  roles: SelectOption[];
  error?: string;
}) {
  const { t } = useTranslation();
  return (
    <SettingsRow
      label={t("workspace.ssoRoleMap")}
      description={t("workspace.ssoRoleMapHint")}
      controlWidth="wide"
    >
      <div className="flex w-full flex-col gap-2">
        {lines.map((line, index) => (
          <div key={index} className="flex items-center gap-2">
            <Input
              className="flex-1"
              aria-label={t("workspace.ssoRoleMapGroup")}
              placeholder={t("workspace.ssoRoleMapGroup")}
              value={line.group}
              onChange={(e) =>
                onChange(
                  lines.map((l, i) => (i === index ? { ...l, group: e.currentTarget.value } : l)),
                )
              }
            />
            <div className="w-48">
              <Select
                lazy
                aria-label={t("workspace.ssoRoleMapRole")}
                placeholder={t("workspace.ssoRoleMapRole")}
                options={roles}
                value={line.role || undefined}
                onValueChange={(role) =>
                  onChange(lines.map((l, i) => (i === index ? { ...l, role } : l)))
                }
              />
            </div>
            <Button
              size="sm"
              variant="ghost"
              aria-label={t("workspace.ssoRoleMapRemove")}
              onClick={() => onChange(lines.filter((_, i) => i !== index))}
            >
              ×
            </Button>
          </div>
        ))}
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
        <div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onChange([...lines, { group: "", role: "" }])}
          >
            {t("workspace.ssoRoleMapAdd")}
          </Button>
        </div>
      </div>
    </SettingsRow>
  );
}
