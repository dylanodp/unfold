/** RFC 4180 CSV (or TSV with a tab delimiter): quoted fields, doubled quotes, newlines in quotes. */
export function parseDelimited(text: string, delimiter = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index++;
        } else quoted = false;
      } else field += char;
      continue;
    }
    if (char === '"' && field === "") quoted = true;
    else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function serializeDelimited(rows: ReadonlyArray<ReadonlyArray<string>>, delimiter = ","): string {
  const escape = (value: string) =>
    value.includes(delimiter) || value.includes('"') || value.includes("\n") || value.includes("\r")
      ? `"${value.replace(/"/g, '""')}"`
      : value;
  return `${rows.map((row) => row.map(escape).join(delimiter)).join("\n")}\n`;
}
