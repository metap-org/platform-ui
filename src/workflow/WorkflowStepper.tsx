import { useMemo } from "react";
import type { EntityWorkflow } from "../metadata/types";
import { computeLevels, groupByLevel } from "./layout";

/**
 * Where a record is in its process: the steps from top to bottom, with the present one marked. States
 * that follow from the same step share a line. The columns of `layout.ts` are those of
 * `WorkflowDiagram`, so the two never disagree about the order.
 */
export function WorkflowStepper({
  workflow,
  currentState,
  valueLabel = (state) => state,
}: {
  workflow: EntityWorkflow;
  currentState: string;
  /** Names a state (default: the stored value). */
  valueLabel?: (state: string) => string;
}) {
  const steps = useMemo(() => groupByLevel(computeLevels(workflow)), [workflow]);
  const at = steps.findIndex((states) => states.includes(currentState));

  return (
    <ol aria-label="workflow" className="flex flex-col">
      {steps.map((states, index) => (
        <li
          key={index}
          aria-current={index === at ? "step" : undefined}
          className="relative flex gap-3 pb-4 last:pb-0"
        >
          {index < steps.length - 1 ? (
            <span
              aria-hidden
              className={`absolute bottom-0 left-[5px] top-4 w-0.5 ${index < at ? "bg-primary" : "bg-border"}`}
            />
          ) : null}
          <span
            aria-hidden
            className={`relative mt-1 h-3 w-3 shrink-0 rounded-full border-2 ${
              index < at
                ? "border-primary bg-primary"
                : index === at
                  ? "border-primary bg-background ring-[3px] ring-primary/20"
                  : "border-border bg-background"
            }`}
          />
          <span className="text-sm leading-5">
            {states.map((state, i) => (
              <span key={state}>
                {i > 0 ? <span className="text-muted-foreground"> / </span> : null}
                <span
                  className={
                    state === currentState
                      ? "font-semibold text-foreground"
                      : "text-muted-foreground"
                  }
                >
                  {valueLabel(state)}
                </span>
              </span>
            ))}
          </span>
        </li>
      ))}
    </ol>
  );
}
