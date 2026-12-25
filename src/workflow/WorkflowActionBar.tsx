import { Alert } from "@metap/ui";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { RecordCapabilities } from "../detail/recordCapabilities";
import { useEntityLabels } from "../i18n/useEntityLabels";
import type { EntityWorkflow } from "../metadata/types";
import { TransitionButtons } from "./TransitionButtons";
import { useTransitions } from "./useTransitions";
import { WorkflowVisualizeDialog } from "./WorkflowVisualizeDialog";

type RecordDto = { id: string; version: number; data: Record<string, unknown> };

/** The buttons that change the state of a record, for a page of an app. `RecordDetail` and
 * `RecordWorkspace` have them in their header. */
export function WorkflowActionBar({
  entityName,
  recordId,
  version,
  workflow,
  currentState,
  capabilities,
  onTransitioned,
}: {
  entityName: string;
  recordId: string;
  version: number;
  workflow: EntityWorkflow;
  currentState: string;
  capabilities: RecordCapabilities;
  onTransitioned: (record: RecordDto) => void;
}) {
  const { t } = useTranslation();
  const { transitionLabel, valueLabel } = useEntityLabels(entityName);
  const stateLabel = useCallback(
    (state: string) => valueLabel(workflow.stateField, state),
    [valueLabel, workflow.stateField],
  );
  const { error, run, ...transitions } = useTransitions({
    entityName,
    recordId,
    version,
    workflow,
    currentState,
    capabilities,
    onTransitioned,
  });

  return (
    <div className="flex flex-col gap-2">
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <div className="flex flex-wrap items-center gap-2">
        <TransitionButtons
          {...transitions}
          onTransition={(action) => void run(action)}
          transitionLabel={transitionLabel}
          stateLabel={stateLabel}
        />
        <WorkflowVisualizeDialog
          {...transitions}
          label={t("workflow.visualize")}
          title={t("workflow.title")}
          workflow={workflow}
          currentState={currentState}
          onTransition={(action) => void run(action)}
          transitionLabel={transitionLabel}
          stateLabel={stateLabel}
          showActions={false}
        />
      </div>
    </div>
  );
}
