import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorReason } from "../api/errorReason";
import { useInvalidateRecords } from "../api/records";

/** Something that a file has, and the line where it starts. The line is its name while it is imported. */
export type ImportItem = { row: number };

/** How saving one item ended. */
export type ImportOutcome = {
  message: string;
  /** The record that has it now, for a link. */
  id?: string;
  failed?: boolean;
  /** It failed, and would fail again. */
  final?: boolean;
};

/** An item with what is wrong with it. One without problems can be saved. */
export type CheckedItem<T> = {
  item: T;
  problems: string[];
  /** What saving will do, where that is not the same for all. */
  ready?: string;
};

type Outcomes = ReadonlyMap<number, ImportOutcome>;
const NONE: Outcomes = new Map();

/** Those that can be saved now: right, and not saved yet. */
export function waitingItems<T extends ImportItem>(
  checked: CheckedItem<T>[],
  outcomes: Outcomes,
): T[] {
  return checked
    .filter(({ item, problems }) => {
      const outcome = outcomes.get(item.row);
      return problems.length === 0 && (!outcome || (outcome.failed && !outcome.final));
    })
    .map(({ item }) => item);
}

/**
 * The state of an `ImportPage`. An app asks the server about `items`, such as which of them are there already, says
 * for each what is wrong, and gives that to the page.
 */
export function useImport<T extends ImportItem>({
  read,
  settings = "",
}: {
  /** The items of a file, or why it has none. */
  read: (file: string) => T[] | { refused: string };
  /** What `read` and saving depend on besides the file. With another one, everything starts afresh. */
  settings?: string;
}) {
  const { t } = useTranslation();
  const invalidateRecords = useInvalidateRecords();
  const [file, setFile] = useState<{ content: string }>();
  const [ended, setEnded] = useState({ settings, outcomes: NONE });
  const [busy, setBusy] = useState(false);
  // `read` is a new function each time. What it depends on is in `settings`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const found = useMemo(() => (file ? read(file.content) : []), [file, settings]);
  const items = Array.isArray(found) ? found : [];
  const outcomes = ended.settings === settings ? ended.outcomes : NONE;

  /** Saves one after the other. One that fails does not stop the others, and can be tried again. */
  async function save(
    these: T[],
    saveOne: (item: T, before: ImportOutcome | undefined) => Promise<ImportOutcome>,
  ) {
    setBusy(true);
    const now = new Map(outcomes);
    for (const item of these) {
      const before = now.get(item.row);
      try {
        now.set(item.row, await saveOne(item, before));
      } catch (failure) {
        const message = errorReason(failure) ?? t("common.somethingWentWrong");
        now.set(item.row, { id: before?.id, message, failed: true });
      }
      setEnded({ settings, outcomes: new Map(now) });
    }
    invalidateRecords();
    setBusy(false);
  }

  return {
    items,
    refused: Array.isArray(found) ? undefined : found.refused,
    outcomes,
    busy,
    save,
    open: (content: string) => {
      setFile({ content });
      setEnded({ settings, outcomes: NONE });
    },
  };
}

export type Importing<T extends ImportItem> = ReturnType<typeof useImport<T>>;
