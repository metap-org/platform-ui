import {
  Alert,
  Button,
  PageHeader,
  SectionCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@metap/ui";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiErrorMessage } from "../api/ApiErrorMessage";
import { downloadCsv } from "../lib/csv";
import { useNavigationAdapter } from "../navigation/NavigationContext";
import { CsvUpload } from "./CsvUpload";
import {
  waitingItems,
  type CheckedItem,
  type Importing,
  type ImportItem,
  type ImportOutcome,
} from "./useImport";

export type ImportColumn<T> = {
  key: string;
  header: string;
  /** Numbers stand at the right. */
  numeric?: boolean;
  cell: (item: T, checked: CheckedItem<T>) => ReactNode;
};

/**
 * Reads a file of a spreadsheet and saves what is right in it: choose a file, see each item with its problems, save,
 * and see how each ended. An app says how to read and check an item, which columns to show, and how to save one.
 */
export function ImportPage<T extends ImportItem>({
  importing,
  entity,
  back,
  title,
  description,
  example,
  fileHint,
  settings,
  options,
  error,
  listTitle,
  checked,
  columns,
  saveLabel,
  onSave,
}: {
  importing: Importing<T>;
  /** Of the records that are made, for the links to them. */
  entity: string;
  back?: ReactNode;
  title: string;
  description?: string;
  /** A small file that works. */
  example?: { name: string; rows: (string | number)[][] };
  /** Which columns the file needs. */
  fileHint: string;
  /** Fields above the file: what somebody chooses before. */
  settings?: ReactNode;
  /** Fields below it. */
  options?: ReactNode;
  /** Why the items could not be checked. */
  error?: unknown;
  listTitle: string;
  /** Undefined as long as it is not known. */
  checked: CheckedItem<T>[] | undefined;
  columns: ImportColumn<T>[];
  saveLabel: (count: number) => string;
  /** Saves one item. What it throws is the reason why it failed. */
  onSave: (item: T, before: ImportOutcome | undefined) => Promise<ImportOutcome>;
}) {
  const { t } = useTranslation();
  const { busy, outcomes, refused, open, save } = importing;
  const good = checked?.filter((one) => one.problems.length === 0).length ?? 0;
  const wrong = (checked?.length ?? 0) - good;
  const waiting = checked ? waitingItems(checked, outcomes) : [];
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        back={back}
        className="mb-0"
        title={title}
        description={description}
        actions={
          example ? (
            <Button variant="outline" onClick={() => downloadCsv(example.name, example.rows)}>
              {t("import.example")}
            </Button>
          ) : null
        }
      />
      <SectionCard title={t("import.file")}>
        <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
          {settings}
          <CsvUpload hint={fileHint} disabled={busy} onFile={open} />
          {options}
        </fieldset>
      </SectionCard>
      {refused ? <Alert variant="destructive">{refused}</Alert> : null}
      {error ? <ApiErrorMessage error={error} /> : null}
      {checked && checked.length > 0 ? (
        <SectionCard
          title={listTitle}
          actions={
            <Button
              loading={busy}
              disabled={waiting.length === 0}
              onClick={() => void save(waiting, onSave)}
            >
              {saveLabel(waiting.length)}
            </Button>
          }
        >
          {wrong > 0 ? (
            <p className="mb-3 text-sm text-destructive">
              {t("import.wrong", { number: String(wrong) })}
            </p>
          ) : null}
          {busy ? (
            <p role="status" className="mb-3 text-sm text-muted-foreground">
              {t("import.progress", { done: String(outcomes.size), number: String(good) })}
            </p>
          ) : null}
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("import.row")}</TableHead>
                  {columns.map((column) => (
                    <TableHead
                      key={column.key}
                      className={column.numeric ? "text-right" : undefined}
                    >
                      {column.header}
                    </TableHead>
                  ))}
                  <TableHead>{t("import.state")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {checked.map((one) => (
                  <TableRow key={one.item.row}>
                    <TableCell className="tabular-nums">{one.item.row}</TableCell>
                    {columns.map((column) => (
                      <TableCell
                        key={column.key}
                        className={column.numeric ? "text-right tabular-nums" : undefined}
                      >
                        {column.cell(one.item, one)}
                      </TableCell>
                    ))}
                    <TableCell>
                      <State
                        entity={entity}
                        problems={one.problems}
                        ready={one.ready ?? t("import.ready")}
                        outcome={outcomes.get(one.item.row)}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </SectionCard>
      ) : null}
    </div>
  );
}

function State({
  entity,
  problems,
  ready,
  outcome,
}: {
  entity: string;
  problems: string[];
  ready: string;
  outcome?: ImportOutcome;
}) {
  const nav = useNavigationAdapter();
  if (outcome) {
    const message = (
      <span className={outcome.failed ? "text-destructive" : undefined}>{outcome.message}</span>
    );
    if (!outcome.id) return message;
    return (
      <nav.Link to={nav.toRecordDetail(entity, outcome.id)} className="underline">
        {message}
      </nav.Link>
    );
  }
  if (problems.length === 0) return <span className="text-muted-foreground">{ready}</span>;
  return (
    <ul className="text-destructive">
      {problems.map((problem, index) => (
        <li key={index}>{problem}</li>
      ))}
    </ul>
  );
}
