import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@metap/ui";
import { useTranslation } from "react-i18next";
import type { WorkflowTransition } from "../metadata/types";
import type { TransitionAvailability } from "../detail/recordCapabilities";
import { guardReason } from "./guardMessage";

/** More of them become a menu: a row of buttons where all look alike helps nobody. */
const MOST_BUTTONS = 2;

/** What one can do with a record in its state. A button says what it does, and its tooltip which
 * state follows, or why it cannot be pressed. Renders inside a `TooltipProvider` — see
 * `field/FieldValue`'s doc comment. */
export function TransitionButtons({
  availableTransitions,
  transitionInfo,
  pendingAction,
  onTransition,
  transitionLabel,
  stateLabel = (state) => state,
  primary,
  hideEmpty = false,
}: {
  availableTransitions: WorkflowTransition[];
  transitionInfo: Map<string, TransitionAvailability>;
  pendingAction: string | null;
  onTransition: (action: string) => void;
  transitionLabel: (action: string, fallback: string) => string;
  /** Names a state (default: the stored value). */
  stateLabel?: (state: string) => string;
  /** The action that is the next step, shown as the one main button. */
  primary?: string;
  /** Nothing at all, in place of a sentence, when there is nothing to do. */
  hideEmpty?: boolean;
}) {
  const { t } = useTranslation();

  if (availableTransitions.length === 0) {
    return hideEmpty ? null : (
      <p className="text-sm text-muted-foreground">{t("workflow.noActions")}</p>
    );
  }

  const all = availableTransitions.map((transition) => {
    const info = transitionInfo.get(transition.action);
    const blocked = info ? !info.available : false;
    return {
      action: transition.action,
      label: transitionLabel(transition.action, transition.label),
      hint: blocked && info ? guardReason(t, info) : `→ ${stateLabel(transition.to)}`,
      disabled: blocked || pendingAction !== null,
    };
  });

  if (all.length > MOST_BUTTONS) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" loading={pendingAction !== null}>
            {t("workflow.change")}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {all.map((one) => (
            <DropdownMenuItem
              key={one.action}
              disabled={one.disabled}
              title={one.hint}
              onSelect={() => onTransition(one.action)}
            >
              {one.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {all.map((one) => (
        <Tooltip key={one.action}>
          <TooltipTrigger asChild>
            <span>
              <Button
                variant={one.action === primary ? "default" : "outline"}
                disabled={one.disabled}
                loading={pendingAction === one.action}
                onClick={() => onTransition(one.action)}
              >
                {one.label}
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>{one.hint}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
}
