import { Separator } from "@metap/ui";
import { useTranslation } from "react-i18next";

/** The line between two ways to do the same. */
export function Or() {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-3">
      <Separator className="flex-1" />
      <span className="text-xs text-muted-foreground">{t("login.orDivider")}</span>
      <Separator className="flex-1" />
    </div>
  );
}
