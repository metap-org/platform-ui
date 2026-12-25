import { Alert, Button, Input, toast } from "@metap/ui";
import { useTranslation } from "react-i18next";
import { ApiError } from "../api/client";
import { roleDisplayName, type AdminRole, type UserStatus } from "./userAdminApi";

export const KNOWN_ERRORS = ["last_admin", "self_modification", "already_member", "weak_password"];
/** The server's refusals get their own message; anything else shows the server's text. */
export function useActionError() {
  const { t } = useTranslation();
  return (err: unknown) => {
    const code = err instanceof ApiError ? err.code : "";
    if (KNOWN_ERRORS.includes(code)) return t(`admin.users.error_${code}`);
    return err instanceof Error ? err.message : t("common.somethingWentWrong");
  };
}

export function statusVariant(status: UserStatus): "success-soft" | "secondary" | "warning-soft" {
  if (status === "active") return "success-soft";
  if (status === "invited") return "warning-soft";
  return "secondary";
}

export function Initials({ text, size = "sm" }: { text: string; size?: "sm" | "lg" }) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary ${size === "lg" ? "h-11 w-11 text-sm" : "h-7 w-7 text-[11px]"}`}
    >
      {text.slice(0, 2).toUpperCase() || "?"}
    </span>
  );
}

export function roleOptions(roles: AdminRole[] | undefined) {
  return (roles ?? []).map((role) => ({ value: role.name, label: roleDisplayName(role) }));
}

/** Shown when an invitation link couldn't be emailed: the admin copies it and passes it on. */
export function InviteLinkNotice({ url }: { url: string }) {
  const { t } = useTranslation();
  return (
    <Alert className="flex flex-col gap-2">
      <span className="text-sm">{t("admin.users.inviteNotEmailed")}</span>
      <div className="flex items-center gap-2">
        <Input
          className="h-8 text-xs"
          readOnly
          value={url}
          aria-label={t("admin.users.inviteLink")}
        />
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void navigator.clipboard
              .writeText(url)
              .then(() => toast(t("admin.users.inviteLinkCopied")))
          }
        >
          {t("admin.users.copy")}
        </Button>
      </div>
    </Alert>
  );
}
