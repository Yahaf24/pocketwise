// The data of a report as a real Excel file, XLSX (D21). No library: an XLSX file is a few XML files in a ZIP.
// A sheet is { name, header, rows }. A cell is a text, a number, { money: agorot } or { date: "YYYY-MM-DD" }.
// Text is stored as text, so Excel never reads what the user typed as a formula.

/** Agorot as shekels with two decimals, built from the integer so no float is involved. */
export const shekels = (agorot) => `${Math.trunc(agorot / 100)}.${String(agorot % 100).padStart(2, "0")}`;

/** A difference, which may be below zero. */
export const signedShekels = (agorot) => `${agorot < 0 ? "-" : ""}${shekels(Math.abs(agorot))}`;

const xml = (text) => String(text ?? "").replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const column = (i) => (i < 26 ? "" : column(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
const excelDay = (iso) => (Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000;

const HEADER = 1, MONEY = 2, DATE = 3; // the styles in styles.xml

function cell(value, ref, header) {
  if (value?.money !== undefined) return `<c r="${ref}" s="${MONEY}"><v>${signedShekels(value.money)}</v></c>`;
  if (value?.date) return `<c r="${ref}" s="${DATE}"><v>${excelDay(value.date)}</v></c>`;
  if (typeof value === "number") return `<c r="${ref}"><v>${value}</v></c>`;
  return `<c r="${ref}" t="inlineStr"${header ? ` s="${HEADER}"` : ""}><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
}

const width = (value) => (value?.money !== undefined || value?.date ? 14 : String(value ?? "").length + 3);

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const DOC = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";

function worksheet({ header, rows }, rtl) {
  const all = [header, ...rows];
  const cols = header.map((_, i) => Math.min(60, Math.max(10, ...all.map((row) => width(row[i])))));
  return `${HEAD}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"${rtl ? ' rightToLeft="1"' : ""}>`
    + '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + `<cols>${cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`
    + `<sheetData>${all.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, column(c) + (r + 1), r === 0)).join("")}</row>`).join("")}`
    + "</sheetData></worksheet>";
}

const STYLES = `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/>`
  + '<numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>'
  + '<font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill>'
  + '<fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8E7FB"/></patternFill></fill></fills>'
  + '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/>'
  + '<xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="164" applyNumberFormat="1"/>'
  + '<xf numFmtId="165" applyNumberFormat="1"/></cellXfs></styleSheet>';

/** Sheet names may not hold some signs, are at most 31 long, and must differ from each other. */
function sheetNames(sheets) {
  const used = new Set();
  return sheets.map(({ name }) => {
    const base = name.replace(/[\[\]:*?\/\\]/g, " ").slice(0, 28).trim() || "Sheet";
    let unique = base;
    for (let n = 2; used.has(unique.toLowerCase()); n++) unique = `${base} ${n}`;
    used.add(unique.toLowerCase());
    return unique;
  });
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes) => (bytes.reduce((c, b) => CRC[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

/** A ZIP without compression: { path: text } to bytes. */
function zip(files) {
  const encoder = new TextEncoder(), parts = [], directory = [];
  const record = (fields) => {
    const size = fields.reduce((sum, [bytes]) => sum + bytes, 0), view = new DataView(new ArrayBuffer(size));
    let at = 0;
    for (const [bytes, value] of fields) {
      if (bytes === 2) view.setUint16(at, value, true);
      else view.setUint32(at, value, true);
      at += bytes;
    }
    return new Uint8Array(view.buffer);
  };
  let offset = 0;
  for (const [path, text] of Object.entries(files)) {
    const name = encoder.encode(path), data = encoder.encode(text);
    // version, flags (names are UTF-8), no compression, a fixed date, checksum and sizes
    const shared = [[2, 20], [2, 0x0800], [2, 0], [2, 0], [2, 0x21], [4, crc32(data)], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
    parts.push(record([[4, 0x04034b50], ...shared]), name, data);
    directory.push(record([[4, 0x02014b50], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), name);
    offset += 30 + name.length + data.length;
  }
  const size = directory.reduce((sum, part) => sum + part.length, 0), count = directory.length / 2;
  const end = record([[4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count], [4, size], [4, offset], [2, 0]]);
  const all = [...parts, ...directory, end], out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of all) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** The workbook as bytes. `rtl` opens every sheet from right to left, for Hebrew and Arabic. */
export function toXlsx(sheets, { rtl = true } = {}) {
  const names = sheetNames(sheets);
  const rels = (list) => `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${list.map(([type, target], i) =>
    `<Relationship Id="rId${i + 1}" Type="${DOC}/${type}" Target="${target}"/>`).join("")}</Relationships>`;
  const part = (path, type) => `<Override PartName="/xl/${path}" ContentType="${TYPE}.${type}+xml"/>`;
  return zip({
    "[Content_Types].xml": `${HEAD}<Types xmlns="${PACKAGE}/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + `<Default Extension="xml" ContentType="application/xml"/>${part("workbook.xml", "sheet.main")}${part("styles.xml", "styles")}`
      + `${sheets.map((_, i) => part(`worksheets/sheet${i + 1}.xml`, "worksheet")).join("")}</Types>`,
    "_rels/.rels": rels([["officeDocument", "xl/workbook.xml"]]),
    "xl/workbook.xml": `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${DOC}"><bookViews><workbookView/></bookViews><sheets>`
      + `${names.map((name, i) => `<sheet name="${xml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": rels([...sheets.map((_, i) => ["worksheet", `worksheets/sheet${i + 1}.xml`]), ["styles", "styles.xml"]]),
    "xl/styles.xml": STYLES,
    ...Object.fromEntries(sheets.map((sheet, i) => [`xl/worksheets/sheet${i + 1}.xml`, worksheet(sheet, rtl)])),
  });
}
