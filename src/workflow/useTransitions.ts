import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../api/client";
import { transitionRecord, useInvalidateRecords } from "../api/records";
import type { RecordCapabilities } from "../detail/recordCapabilities";
import type { EntityWorkflow } from "../metadata/types";
import { guardErrorMessage } from "./guardMessage";

type RecordDto = { id: string; version: number; data: Record<string, unknown> };

/** The ways out of the state of a record, and the one that is being taken. */
export function useTransitions({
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
  workflow: EntityWorkflow | undefined;
  currentState: string;
  capabilities: RecordCapabilities | undefined;
  onTransitioned: (record: RecordDto) => void;
}) {
  const { t } = useTranslation();
  const invalidateRecords = useInvalidateRecords();
  const [error, setError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const availableTransitions = useMemo(
    () => (workflow?.transitions ?? []).filter((one) => one.from === currentState),
    [workflow, currentState],
  );
  const transitionInfo = useMemo(
    () => new Map((capabilities?.transitions ?? []).map((one) => [one.action, one])),
    [capabilities],
  );

  async function run(action: string) {
    setError(null);
    setPendingAction(action);
    try {
      const response = await transitionRecord(entityName, recordId, action, version);
      invalidateRecords();
      onTransitioned(response.data);
    } catch (failure) {
      setError(
        failure instanceof ApiError
          ? guardErrorMessage(t, failure)
          : t("common.somethingWentWrong"),
      );
    } finally {
      setPendingAction(null);
    }
  }

  return { availableTransitions, transitionInfo, pendingAction, error, run };
}
