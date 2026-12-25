import type { ReactElement } from "react";
import { Button, Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@metap/ui";
import { WorkflowDiagram } from "./WorkflowDiagram";
import type { TransitionAvailability } from "../detail/recordCapabilities";
import type { EntityWorkflow, WorkflowTransition } from "../metadata/types";

/** A button that opens the diagram of a workflow. */
export function WorkflowVisualizeDialog({
  label,
  title = label,
  workflow,
  currentState,
  availableTransitions,
  transitionInfo,
  pendingAction,
  onTransition,
  transitionLabel,
  stateLabel,
  showActions,
  trigger,
}: {
  label: string;
  /** Of the dialog, where it is not the text of the button. */
  title?: string;
  workflow: EntityWorkflow;
  currentState: string;
  availableTransitions: WorkflowTransition[];
  transitionInfo: Map<string, TransitionAvailability>;
  pendingAction: string | null;
  onTransition: (action: string) => void;
  transitionLabel: (action: string, fallback: string) => string;
  /** Names a state (default: the stored value). */
  stateLabel?: (state: string) => string;
  /** The buttons below the diagram. Off where the page has them already. */
  showActions?: boolean;
  /** In place of the button. */
  trigger?: ReactElement;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>{trigger ?? <Button variant="ghost">{label}</Button>}</DialogTrigger>
      <DialogContent aria-describedby={undefined} className="max-w-3xl">
        <DialogHeader className="mb-4">
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <WorkflowDiagram
          workflow={workflow}
          currentState={currentState}
          availableTransitions={availableTransitions}
          transitionInfo={transitionInfo}
          pendingAction={pendingAction}
          onTransition={onTransition}
          transitionLabel={transitionLabel}
          stateLabel={stateLabel}
          showActions={showActions}
        />
      </DialogContent>
    </Dialog>
  );
}
