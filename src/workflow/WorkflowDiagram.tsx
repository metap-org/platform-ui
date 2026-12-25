import { useId, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { TransitionAvailability } from "../detail/recordCapabilities";
import type { EntityWorkflow, WorkflowTransition } from "../metadata/types";
import { layoutDiagram, roundedPath } from "./diagramLayout";
import { guardReason } from "./guardMessage";
import { TransitionButtons } from "./TransitionButtons";

/** All states of a workflow and the ways between them, at the size that they need. The state of the
 * record and the ways out of it have the accent color; everything else stays quiet. */
export function WorkflowDiagram({
  workflow,
  currentState,
  availableTransitions,
  transitionInfo,
  pendingAction,
  onTransition,
  transitionLabel,
  stateLabel = (state) => state,
  showActions = true,
}: {
  workflow: EntityWorkflow;
  currentState: string;
  availableTransitions: WorkflowTransition[];
  transitionInfo: Map<string, TransitionAvailability>;
  pendingAction: string | null;
  onTransition: (action: string) => void;
  transitionLabel: (action: string, fallback: string) => string;
  /** Names a state (default: the stored value). */
  stateLabel?: (state: string) => string;
  /** The buttons below. Off where the page has them already. */
  showActions?: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const diagram = useMemo(
    () => layoutDiagram(workflow, stateLabel, transitionLabel),
    [workflow, stateLabel, transitionLabel],
  );
  const { nodeWidth, nodeHeight } = diagram;

  const lookOf = (transition: WorkflowTransition) => {
    if (transition.from !== currentState) return "rest" as const;
    const info = transitionInfo.get(transition.action);
    return info && !info.available ? ("blocked" as const) : ("open" as const);
  };
  const looks = {
    rest: { line: "stroke-muted-foreground/50", text: "fill-muted-foreground", arrow: "rest" },
    open: { line: "stroke-primary", text: "fill-primary font-medium", arrow: "open" },
    blocked: { line: "stroke-muted-foreground", text: "fill-muted-foreground", arrow: "rest" },
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto rounded-md border border-border bg-background">
        <svg
          viewBox={`0 0 ${diagram.width} ${diagram.height}`}
          width={diagram.width}
          height={diagram.height}
          className="mx-auto block"
          role="group"
          aria-label={t("workflow.visualize")}
        >
          <defs>
            {(["rest", "open"] as const).map((look) => (
              <marker
                key={look}
                id={`${id}-${look}`}
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path
                  d="M1,1 L9,5 L1,9"
                  fill="none"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={look === "open" ? "stroke-primary" : "stroke-muted-foreground"}
                />
              </marker>
            ))}
          </defs>
          {diagram.edges.map(({ key, transition, points }) => {
            const look = lookOf(transition);
            return (
              <path
                key={key}
                d={roundedPath(points)}
                fill="none"
                strokeWidth={1.5}
                strokeDasharray={look === "blocked" ? "4 4" : undefined}
                className={looks[look].line}
                markerEnd={`url(#${id}-${looks[look].arrow})`}
              />
            );
          })}
          {diagram.edges.map(({ key, transition, label, labelAt, labelWidth }) => {
            const look = lookOf(transition);
            const info = transitionInfo.get(transition.action);
            return (
              <g key={key}>
                {look === "blocked" && info ? <title>{guardReason(t, info)}</title> : null}
                <rect
                  x={labelAt.x - labelWidth / 2}
                  y={labelAt.y - 9}
                  width={labelWidth}
                  height={18}
                  rx={4}
                  className="fill-background"
                />
                <text
                  x={labelAt.x}
                  y={labelAt.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={11}
                  className={looks[look].text}
                >
                  {label}
                </text>
              </g>
            );
          })}
          {diagram.nodes.map(({ state, x, y }) => {
            const current = state === currentState;
            const middle = y + nodeHeight / 2;
            return (
              <g key={state}>
                {state === workflow.initialState ? (
                  <>
                    <circle cx={x - 22} cy={middle} r={4} className="fill-muted-foreground" />
                    <path
                      d={`M${x - 18},${middle} L${x},${middle}`}
                      strokeWidth={1.5}
                      className="stroke-muted-foreground/50"
                      markerEnd={`url(#${id}-rest)`}
                    />
                  </>
                ) : null}
                <rect
                  x={x}
                  y={y}
                  width={nodeWidth}
                  height={nodeHeight}
                  rx={8}
                  strokeWidth={current ? 2 : 1}
                  className={
                    current ? "fill-background stroke-primary" : "fill-background stroke-border"
                  }
                />
                <text
                  x={x + nodeWidth / 2}
                  y={middle}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={13}
                  fontWeight={current ? 600 : 500}
                  className={current ? "fill-primary" : "fill-foreground"}
                >
                  {stateLabel(state)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      {showActions ? (
        <TransitionButtons
          availableTransitions={availableTransitions}
          transitionInfo={transitionInfo}
          pendingAction={pendingAction}
          onTransition={onTransition}
          transitionLabel={transitionLabel}
          stateLabel={stateLabel}
        />
      ) : null}
    </div>
  );
}
