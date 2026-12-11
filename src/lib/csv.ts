/**
 * One spreadsheet cell. Guests type their own names and emails, so a value that a spreadsheet
 * would run as a formula (starting with = + - @, a tab or a line break) is prefixed with an
 * apostrophe and shown as text instead.
 */
export function csvCell(value: unknown): string {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r\n]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function csvRow(values: unknown[]): string {
  return values.map(csvCell).join(",");
}
