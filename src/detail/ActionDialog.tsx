import { useState } from "react";
import { Alert, Button, Dialog, DialogContent, DialogHeader, DialogTitle, toast } from "@metap/ui";
import { useTranslation } from "react-i18next";
import { ApiError } from "../api/client";
import { invokeAction, useInvalidateRecords } from "../api/records";
import { FieldInput } from "../field/FieldInput";
import { useEntityLabels } from "../i18n/useEntityLabels";
import { useEntity } from "../metadata/useEntity";

/**
 * A form for an action that the entity declares, on one record. Each input of the action is a field
 * of the entity with the same name, so labels, choices and controls come from the metadata. The
 * dialog starts with what the record holds, sends every field in `fields` (null for an empty one),
 * and shows the errors of the server next to the fields.
 *
 * Mount it when it opens (`{open ? <ActionDialog … /> : null}`), so that it starts afresh.
 */
export function ActionDialog({
  entityName,
  recordId,
  action,
  title,
  fields,
  values = {},
  choices = {},
  onClose,
}: {
  entityName: string;
  recordId: string;
  action: string;
  title: string;
  fields: string[];
  /** The data of the record. */
  values?: Record<string, unknown>;
  /** The values of an enum field that make sense now (default: all). */
  choices?: Record<string, string[]>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { fieldLabel } = useEntityLabels(entityName);
  const { data: entity } = useEntity(entityName);
  const invalidateRecords = useInvalidateRecords();
  const [input, setInput] = useState(() =>
    Object.fromEntries(fields.map((name) => [name, values[name] ?? null])),
  );
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const shown = fields.flatMap((name) => entity?.fields.find((field) => field.name === name) ?? []);
  const fieldErrors = (error instanceof ApiError && error.fieldErrors) || {};
  const elsewhere = Object.entries(fieldErrors).filter(([name]) => !fields.includes(name));

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await invokeAction(entityName, action, { id: recordId, input });
      invalidateRecords();
      toast(t("form.actionSuccess"));
      onClose();
    } catch (failure) {
      setError(failure);
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form
          className="mt-4 flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {error && (Object.keys(fieldErrors).length === 0 || elsewhere.length > 0) ? (
            <Alert variant="destructive">
              {elsewhere.length > 0
                ? elsewhere.map(([name, messages]) => `${name}: ${messages.join(", ")}`).join(". ")
                : error instanceof ApiError
                  ? error.message
                  : t("common.somethingWentWrong")}
            </Alert>
          ) : null}
          {shown.map((field) => (
            <FieldInput
              key={field.name}
              entityName={entityName}
              field={{ ...field, enumValues: choices[field.name] ?? field.enumValues }}
              label={fieldLabel(field.name, field.label)}
              value={input[field.name]}
              onChange={(value) =>
                setInput((before) => ({ ...before, [field.name]: value ?? null }))
              }
              error={fieldErrors[field.name]?.join(", ")}
            />
          ))}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={busy}>
              {t("common.save")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
