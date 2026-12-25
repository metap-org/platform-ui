import type { EntityField, EntitySummary } from "./types";

/** The field that names a record: `name` or `title`, else the first text in its list or at all. */
export function nameField(entity: EntitySummary): EntityField | undefined {
  const listed = (entity.listViews[0]?.fields ?? []).map((name) =>
    entity.fields.find((field) => field.name === name),
  );
  return (
    entity.fields.find((field) => field.name === "name" || field.name === "title") ??
    [...listed, ...entity.fields].find((field) => field?.kind === "string")
  );
}

/** The field with the currency of the amounts of a record, by its name. */
export function currencyField(entity: EntitySummary): EntityField | undefined {
  const hasMoney = entity.fields.some((field) => field.kind === "money");
  return hasMoney ? entity.fields.find((field) => field.name === "currency") : undefined;
}

/** What puts a record in its place (a choice, a link, a day), as opposed to what it says. A page
 * shows these next to its content, a form asks for them there. */
const ASIDE = new Set(["enum", "reference", "boolean", "date", "datetime"]);

export function splitFields(fields: EntityField[]): { main: EntityField[]; aside: EntityField[] } {
  const main = fields.filter((field) => !ASIDE.has(field.kind));
  const aside = fields.filter((field) => ASIDE.has(field.kind));
  return main.length > 0 ? { main, aside } : { main: aside, aside: [] };
}
