import { useMemo, useState } from "react";
import { Autocomplete } from "@metap/ui";
import { useRecord, useRecords, type ApiRecord } from "../api/records";
import type { EntityField } from "../metadata/types";
import { useEntity } from "../metadata/useEntity";
import { useDebouncedValue } from "../hooks/useDebouncedValue";

function labelFor(record: ApiRecord, refDisplayField: string | undefined): string {
  const raw = refDisplayField ? record.data[refDisplayField] : undefined;
  return typeof raw === "string" ? raw : record.id;
}

export function ReferenceFieldInput({
  field,
  value,
  onChange,
  error,
  disabled,
  label = field.label + (field.required ? " *" : ""),
  helperText,
}: {
  field: EntityField;
  value: unknown;
  onChange: (value: unknown) => void;
  error?: string;
  disabled?: boolean;
  label?: string;
  helperText?: string;
}) {
  const refEntity = field.refEntity;
  const currentValue = typeof value === "string" ? value : undefined;

  // Null until the person types: then the input shows the name of the record that is chosen.
  const [searchInput, setSearchInput] = useState<string | null>(null);
  const debouncedSearch = useDebouncedValue(searchInput ?? "", 300);

  // `/api/${refEntity}/*` (REST) doesn't exist since Phase 90 removed REST entity CRUD — found
  // live 2026-09-26, this component was never migrated in Phase 93.
  const { data: currentRecord } = useRecord(refEntity ?? "", refEntity ? currentValue : undefined);

  // No search text yet -> just the first page, unfiltered, so a small reference set (a handful
  // of projects, say) shows options immediately on open instead of looking empty/broken until
  // the caller types something (found live: the combobox for `jira.sprints.project` looked like
  // it wasn't loading anything at all). An empty filter value would now mean "IS NULL" since
  // `metap-query`'s empty-filter-value fix, so this branch omits the filter entirely rather than
  // sending it empty.
  // The server refuses a filter the target's list view does not declare, so a target that cannot
  // be filtered by its display field keeps showing its first page.
  const { data: target } = useEntity(refEntity ?? "", Boolean(refEntity));
  const canFilter = Boolean(
    field.refDisplayField && target?.listViews[0]?.filters.includes(field.refDisplayField),
  );
  const searchFilters =
    debouncedSearch.length > 0 && field.refDisplayField && canFilter
      ? { [field.refDisplayField]: debouncedSearch }
      : {};
  const { data: searchResults } = useRecords(
    refEntity ?? "",
    searchFilters,
    10,
    Boolean(refEntity && field.refDisplayField),
  );

  // Small (~11-element) set, so this was never a real cost — memoized only for consistency with
  // the memoization style used elsewhere.
  const options = useMemo(() => {
    const map = new Map<string, string>();
    if (currentRecord) {
      map.set(currentRecord.id, labelFor(currentRecord, field.refDisplayField));
    }
    for (const record of searchResults ?? []) {
      map.set(record.id, labelFor(record, field.refDisplayField));
    }
    return [...map.entries()].map(([optionValue, optionLabel]) => ({
      value: optionValue,
      label: optionLabel,
    }));
  }, [currentRecord, searchResults, field.refDisplayField]);

  return (
    <Autocomplete
      label={label}
      helperText={helperText}
      options={options}
      value={currentValue}
      inputValue={
        searchInput ?? (currentRecord ? labelFor(currentRecord, field.refDisplayField) : "")
      }
      onInputChange={setSearchInput}
      onValueChange={(selected) => onChange(selected ?? undefined)}
      error={error}
      disabled={disabled}
    />
  );
}
