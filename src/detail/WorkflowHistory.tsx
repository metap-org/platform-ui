import { Spinner } from "@metap/ui";
import { useTranslation } from "react-i18next";
import { ApiErrorMessage } from "../api/ApiErrorMessage";
import { useTenantUsers } from "../auth/useTenantUsers";
import { useEntityLabels } from "../i18n/useEntityLabels";
import { formatDateTime } from "../lib/dates";
import type { EntityWorkflow } from "../metadata/types";
import { useWorkflowEvents } from "./useWorkflowEvents";

/** The transitions that a record has made. Asks for them only once it is shown. */
export function WorkflowHistory({
  entityName,
  recordId,
  workflow,
}: {
  entityName: string;
  recordId: string;
  workflow: EntityWorkflow;
}) {
  const { t } = useTranslation();
  const { transitionLabel, valueLabel } = useEntityLabels(entityName);
  const { data: events, isLoading, error } = useWorkflowEvents(entityName, recordId, true);
  const users = useTenantUsers();

  if (isLoading) return <Spinner size="sm" />;
  if (error) return <ApiErrorMessage error={error} />;
  if (!events || events.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("detail.historyEmpty")}</p>;
  }
  const actionLabel = (action: string) =>
    transitionLabel(
      action,
      workflow.transitions.find((one) => one.action === action)?.label ?? action,
    );

  return (
    <ul className="flex flex-col divide-y divide-border">
      {events.map((event) => {
        const actor = event.actor
          ? (users.find((user) => user.id === event.actor)?.email ?? event.actor)
          : null;
        return (
          <li
            key={event.id}
            className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5 first:pt-0 last:pb-0"
          >
            <span className="text-sm text-foreground">
              {t("detail.historyEntry", {
                action: actionLabel(event.action),
                from: valueLabel(workflow.stateField, event.from_state),
                to: valueLabel(workflow.stateField, event.to_state),
              })}
            </span>
            <span className="text-xs text-muted-foreground">
              {formatDateTime(event.created_at)}
              {actor ? ` · ${t("detail.historyBy", { actor })}` : ""}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
