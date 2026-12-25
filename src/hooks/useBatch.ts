import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorReason } from "../api/errorReason";
import { useInvalidateRecords } from "../api/records";
import { useAsyncAction } from "./useAsyncAction";

/** How one of many changes ended. */
export type BatchResult = { id: string; name: string; message: string; failed: boolean };

/** What a change can answer: a message of its own, and the record that it made, for the link in the list. */
export type BatchAnswer = string | { id: string; message: string } | undefined;

/**
 * One change for each of many records, where some may fail and the others go on. `BatchResults` shows how they ended.
 * Unlike a bulk action of the server, each is a request with checks of its own.
 */
export function useBatch() {
  const { t } = useTranslation();
  const { busy, run } = useAsyncAction();
  const invalidateRecords = useInvalidateRecords();
  const [results, setResults] = useState<BatchResult[]>([]);

  /** Changes one after the other: two changes of the same record would wait for each other anyway. */
  const each = async <T extends { id: string }>(
    items: T[],
    change: (item: T) => Promise<BatchAnswer>,
    label: (item: T) => string,
  ) => {
    const ended: BatchResult[] = [];
    for (const item of items) {
      const result = { id: item.id, name: label(item) };
      try {
        const answer = await change(item);
        const made = typeof answer === "object" ? answer : { message: answer ?? t("batch.done") };
        ended.push({ ...result, ...made, failed: false });
      } catch (failure) {
        const message = errorReason(failure) ?? t("common.somethingWentWrong");
        ended.push({ ...result, message, failed: true });
      }
      setResults([...ended]);
    }
    invalidateRecords();
  };

  return { busy, run, each, results, clear: () => setResults([]) };
}
