import type { FieldKind } from "../metadata/types";

const numberFormatter = new Intl.NumberFormat();
const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

// value is `unknown` (it's whatever came back in a record's JSONB `data`
// blob) — String(unknown) risks "[object Object]" for a non-primitive, so
// every fallback here narrows explicitly instead of calling String() on an
// untyped value.
function safeString(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

/** An entry of a list. One with simple values, such as a price of a region, reads `region: us · cost: 3.5`. */
function readable(value: unknown): string {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return safeString(value);
  const parts = Object.values(value);
  return parts.length > 0 && parts.every((part) => part === null || typeof part !== "object")
    ? Object.entries(value)
        .map(([name, part]) => `${name}: ${safeString(part)}`)
        .join(" · ")
    : JSON.stringify(value);
}

function formatNumber(value: unknown): string {
  return typeof value === "number" ? numberFormatter.format(value) : safeString(value);
}

/** An amount as the server sends it. It is unknown when it is absent. */
export type Amount = number | string | null | undefined;

const amountFormats = new Map<string, Intl.NumberFormat>();

/** An amount of money, which the server sends as a number or as decimal text. Without a currency it
 *  has two decimals, so that amounts below each other line up. One that is unknown is a dash. */
export function formatAmount(value: unknown, locale?: string, currency?: string): string {
  if (value === null || value === undefined || value === "") return "—";
  const amount = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof amount !== "number" || Number.isNaN(amount)) return safeString(value);
  const key = `${locale ?? ""}|${currency ?? ""}`;
  let format = amountFormats.get(key);
  if (!format) {
    format = currency
      ? new Intl.NumberFormat(locale, { style: "currency", currency })
      : new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 4 });
    amountFormats.set(key, format);
  }
  return format.format(amount);
}

/** A `FieldKind -> formatter` map rather than a `switch` — adding a new `FieldKind` means adding
 *  one entry here instead of finding and editing every `switch (kind)` in the package. Also keeps
 *  this file exhaustive over `FieldKind` the same way the old `switch` was: TypeScript errors if a
 *  key is missing (`Record<FieldKind, ...>`), same guarantee a non-exhaustive `switch` doesn't
 *  give. */
const FORMATTERS: Record<FieldKind, (value: unknown) => string> = {
  number: formatNumber,
  money: (value) => formatAmount(value),
  boolean: (value) => (value ? "Yes" : "No"),
  date: (value) =>
    typeof value === "string" ? dateFormatter.format(new Date(value)) : safeString(value),
  datetime: (value) =>
    typeof value === "string" ? dateTimeFormatter.format(new Date(value)) : safeString(value),
  // A multi-value field (widget multiselect/checkboxGroup/tags) holds an array of strings: show it
  // as a list, not as JSON.
  json: (value) => (Array.isArray(value) ? value.map(readable).join(", ") || "—" : readable(value)),
  id: safeString,
  string: safeString,
  reference: safeString,
  enum: safeString,
};

export function formatFieldValue(kind: FieldKind, value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return FORMATTERS[kind](value);
}
