// The report as a PDF file that downloads directly (D21). No library: each page is drawn on a canvas, where the
// browser itself lays out Hebrew and Arabic from right to left, and the pages are put in a PDF as pictures.
// The text in the file therefore can't be selected or searched. The sheets are the ones of reports-export.js.

const PAGE = { width: 1240, height: 1754, margin: 80 }; // A4 at 150 dots per inch
const INK = "#1D1B4B", MUTED = "#5B5F7E", ACCENT = "#4338CA", LINE = "#DDDFF0", SOFT = "#E8E7FB";

/** Break a text into lines no wider than `width`. A single long word is cut, so nothing is lost. */
export function wrap(text, width, measure) {
  const lines = [];
  let line = "";
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next) <= width) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const char of word) {
      if (line && measure(line + char) > width) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
  }
  if (line || !lines.length) lines.push(line);
  return lines;
}

/** A PDF of A4 pages, one JPEG picture on each. `pages` are the JPEG bytes. */
export function toPdf(pages, { width = PAGE.width, height = PAGE.height } = {}) {
  const encoder = new TextEncoder(), parts = [], offsets = [];
  let length = 0;
  const add = (data) => {
    const bytes = typeof data === "string" ? encoder.encode(data) : data;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id, head, stream) => {
    offsets[id] = length;
    add(`${id} 0 obj\n${head}\n`);
    if (stream) {
      add("stream\n");
      add(stream);
      add("\nendstream\n");
    }
    add("endobj\n");
  };
  add("%PDF-1.4\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`);
  pages.forEach((jpeg, i) => {
    const page = 3 + i * 3, draw = encoder.encode("q 595 0 0 842 0 0 cm /Page Do Q");
    object(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${page + 1} 0 R`
      + ` /Resources << /XObject << /Page ${page + 2} 0 R >> >> >>`);
    object(page + 1, `<< /Length ${draw.length} >>`, draw);
    object(page + 2, `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB`
      + ` /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  });
  const xref = length, count = 3 + pages.length * 3;
  add(`xref\n0 ${count}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  add(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/**
 * Draw the sheets as tables on as many pages as needed and return the PDF bytes. `show(value)` turns a money or
 * date cell into text, `title` and `lines` head the first page.
 */
export function reportPdf(sheets, { title, lines = [], printed = "", rtl = true, font = "sans-serif", show }) {
  const { width, height, margin } = PAGE, inner = width - 2 * margin, pages = [];
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  let y = 0;

  const style = (size, bold, colour = INK) => {
    ctx.font = `${bold ? "700 " : ""}${size}px ${font}`;
    ctx.fillStyle = colour;
  };
  /** x is measured from the side where reading starts: the right in Hebrew and Arabic. */
  const write = (text, x, top, { ltr = false, end = false } = {}) => {
    ctx.direction = rtl && !ltr ? "rtl" : "ltr";
    ctx.textAlign = rtl !== end ? "right" : "left";
    ctx.textBaseline = "top";
    ctx.fillText(text, rtl ? width - x : x, top);
  };
  const newPage = () => {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width, height);
    style(26, true, ACCENT);
    write("PocketWise", margin, margin - 30, { ltr: true });
    style(20, false, MUTED);
    write(printed, width - margin, margin - 26, { end: true });
    ctx.fillStyle = ACCENT;
    ctx.fillRect(margin, margin + 12, inner, 4);
    y = margin + 44;
  };
  const finishPage = () => {
    style(20, false, MUTED);
    ctx.direction = "ltr";
    ctx.textAlign = "center";
    ctx.fillText(String(pages.length + 1), width / 2, height - 50);
    const data = atob(canvas.toDataURL("image/jpeg", 0.92).split(",")[1]);
    pages.push(Uint8Array.from(data, (c) => c.charCodeAt(0)));
  };
  const room = (needed) => {
    if (y + needed <= height - margin) return false;
    finishPage();
    newPage();
    return true;
  };
  const paragraph = (text, size, bold, colour, gap = 8) => {
    style(size, bold, colour);
    for (const line of wrap(text, inner, (s) => ctx.measureText(s).width)) {
      room(size * 1.4);
      style(size, bold, colour);
      write(line, margin, y);
      y += size * 1.4;
    }
    y += gap;
  };

  newPage();
  paragraph(title, 46, true, INK);
  for (const line of lines) paragraph(line, 22, false, MUTED, 2);

  for (const { name, header, rows } of sheets) {
    // A column of names gets more room than one of amounts or dates.
    const weights = header.map((_, i) => (rows.some((r) => r[i]?.money !== undefined || r[i]?.date) ? 1 : 1.5));
    const unit = inner / weights.reduce((a, b) => a + b, 0), widths = weights.map((w) => w * unit);
    const tableRow = (row, head) => {
      style(21, head);
      const cells = row.map((v, i) => {
        const text = typeof v === "object" && v !== null ? show(v) : String(v ?? "");
        // Only amounts are forced left to right. A date in Arabic holds direction marks of its own.
        return { ltr: v?.money !== undefined, lines: wrap(text, widths[i] - 24, (s) => ctx.measureText(s).width) };
      });
      const tall = Math.max(...cells.map((c) => c.lines.length)) * 28 + 16;
      const moved = !head && room(tall);
      if (moved) tableRow(header, true);
      if (head) {
        ctx.fillStyle = SOFT;
        ctx.fillRect(margin, y, inner, tall);
      }
      style(21, head);
      let x = margin;
      cells.forEach(({ ltr, lines: text }, i) => {
        text.forEach((line, n) => write(line, x + 12, y + 8 + n * 28, { ltr }));
        x += widths[i];
      });
      y += tall;
      ctx.fillStyle = LINE;
      ctx.fillRect(margin, y - 1, inner, 1);
    };
    room(190); // a heading stays with the start of its table
    y += 24;
    paragraph(name, 30, true, INK);
    tableRow(header, true);
    for (const row of rows) tableRow(row, false);
  }
  finishPage();
  return toPdf(pages);
}
