/** Files of spreadsheets: comma-separated values, as RFC 4180 describes them. */

const FORMULA = /^[=@\t\r]|^[+-](?![\d\s().-]*$)/;
/** A cell that was written with a sign in front, so that a spreadsheet leaves it alone. */
const ESCAPED = /^'[=@+\-\d]/;
const BYTE_ORDER_MARK = "\uFEFF";

/** One file. The mark at the start makes Excel read it as UTF-8. */
export function toCsv(rows: (string | number)[][]): string {
  return BYTE_ORDER_MARK + rows.map((row) => row.map(csvCell).join(",") + "\r\n").join("");
}

/** One cell, for a file that is written in a way of its own. Text that a spreadsheet would run gets a sign in front. */
export function csvCell(value: string | number): string {
  let text = String(value);
  // A spreadsheet would run it, and names and addresses come from strangers.
  if (typeof value === "string" && FORMULA.test(text)) text = `'${text}`;
  return /[",;\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The cells of a file. Spreadsheets in many languages write ; or a tab between them. */
export function parseCsv(file: string): string[][] {
  const text = file.startsWith(BYTE_ORDER_MARK) ? file.slice(1) : file;
  const separator = separatorOf(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  const endRow = () => {
    row.push(value);
    if (row.some((one) => one.trim() !== "")) rows.push(row);
    row = [];
    value = "";
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char !== '"') value += char;
      else if (text[i + 1] === '"') value += text[++i];
      else quoted = false;
    } else if (char === '"' && value === "") quoted = true;
    else if (char === separator) {
      row.push(value);
      value = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else value += char;
  }
  endRow();
  return rows;
}

function separatorOf(text: string): string {
  const first = text.replace(/"[^"]*"/g, "").split(/[\r\n]/, 1)[0] ?? "";
  const count = (char: string) => first.split(char).length;
  return [";", "\t"].reduce((best, one) => (count(one) > count(best) ? one : best), ",");
}

export type CsvRow = {
  /** The line in the spreadsheet, for messages. */
  number: number;
  /** The cell below a heading, trimmed. It is empty when the file does not have it. */
  get: (...headings: string[]) => string;
};

/** The rows below the headings. Upper case, spaces and signs in a heading do not matter. */
export function readCsv(file: string): { headings: string[]; rows: CsvRow[] } {
  const [first = [], ...rest] = parseCsv(file);
  const headings = first.map(plainHeading);
  return {
    headings,
    rows: rest.map((cells, index) => ({
      number: index + 2,
      get: (...names) => {
        for (const name of names) {
          const value = cells[headings.indexOf(plainHeading(name))]?.trim() ?? "";
          if (value) return ESCAPED.test(value) ? value.slice(1) : value;
        }
        return "";
      },
    })),
  };
}

/** A heading without case, spaces and signs, as `headings` of `readCsv` has them. */
export function plainHeading(heading: string): string {
  return heading.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** An amount as people and spreadsheets write it, or null. */
export function readAmount(written: string): number | null {
  let digits = written.replace(/[\s\u00A0\p{Sc}]|^[A-Z]{3}|[A-Z]{3}$/gu, "");
  const comma = digits.lastIndexOf(",");
  const point = digits.lastIndexOf(".");
  // With both, the last one starts the decimals. One comma does so before one or two digits.
  const decimal = comma > point && (point >= 0 || /^\d*,\d{1,2}$/.test(digits)) ? "," : ".";
  digits = digits.replaceAll(decimal === "," ? "." : ",", "").replace(decimal, ".");
  return /^\d+(\.\d{1,4})?$|^\.\d{1,4}$/.test(digits) ? Number(digits) : null;
}

/** Gives the browser a file with this text. */
export function downloadText(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Gives the browser a file for a spreadsheet, from rows or from what `toCsv` made of them. */
export function downloadCsv(name: string, content: string | (string | number)[][]): void {
  const text = typeof content === "string" ? content : toCsv(content);
  downloadText(name, text, "text/csv;charset=utf-8");
}
