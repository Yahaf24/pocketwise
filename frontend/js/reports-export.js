// The data of a report as a CSV file that Excel opens (D21). No library: the columns are plain text and numbers.

/** Agorot as shekels with two decimals, built from the integer so no float is involved. */
export const shekels = (agorot) => `${Math.trunc(agorot / 100)}.${String(agorot % 100).padStart(2, "0")}`;

/** A difference, which may be below zero. */
export const signedShekels = (agorot) => `${agorot < 0 ? "-" : ""}${shekels(Math.abs(agorot))}`;

/** One cell. Text the user typed must never be read by Excel as a formula. */
function cell(value) {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text) && !/^-\d+\.\d{2}$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The first character (BOM) tells Excel the file is UTF-8, so Hebrew and Arabic stay readable. */
export const toCsv = (rows) => `\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
