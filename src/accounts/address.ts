/** The address of a workspace from what a person typed: a name, or the whole address of a workspace. */
export function toAddress(text: string, domain: string): string {
  const typed = text
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[/:].*$/, "");
  const name = typed.endsWith("." + domain) ? typed.slice(0, -domain.length - 1) : typed;
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
