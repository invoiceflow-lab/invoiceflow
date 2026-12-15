import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { formatDate, STATUS_LABELS, type InvoiceDocument } from "@/lib/invoices";
import { formatMoney } from "@/lib/money";

// Server-side invoice PDF using pdf-lib's built-in Helvetica. Standard fonts
// only cover WinAnsi, so text is reduced to that character set.
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";

export function toWinAnsi(text: string): string {
  let result = "";
  for (const char of text.normalize("NFC")) {
    const code = char.codePointAt(0) ?? 0;
    if (char === "\n" || (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRA.includes(char)) {
      result += char;
    } else if (char === "\t") {
      result += " ";
    } else {
      result += "?";
    }
  }
  return result;
}

const PAGE = { width: 612, height: 792, margin: 48 };
const COLORS = { text: rgb(0.07, 0.09, 0.15), muted: rgb(0.42, 0.45, 0.5), line: rgb(0.88, 0.89, 0.91), accent: rgb(0.31, 0.27, 0.9) };

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of toWinAnsi(text).split("\n")) {
    let current = "";
    for (const word of paragraph.split(/\s+/)) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) lines.push(current);
      // Hard-break words longer than the column.
      let rest = word;
      while (font.widthOfTextAtSize(rest, size) > maxWidth && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > maxWidth) cut--;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      current = rest;
    }
    lines.push(current);
  }
  return lines;
}

export async function renderInvoicePdf(doc: InvoiceDocument, logo?: { bytes: Uint8Array; type: string } | null): Promise<Uint8Array> {
  const { invoice, items, client, workspace } = doc;
  const pdf = await PDFDocument.create();
  pdf.setTitle(toWinAnsi(`Invoice ${invoice.number}`));
  pdf.setAuthor(toWinAnsi(workspace.name));
  pdf.setProducer("InvoiceFlow");
  pdf.setCreator("InvoiceFlow");

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const money = (cents: number) => toWinAnsi(formatMoney(cents, invoice.currency));

  let page: PDFPage = pdf.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - PAGE.margin;
  const right = PAGE.width - PAGE.margin;

  const text = (value: string, x: number, yPos: number, opts: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb> } = {}) => {
    page.drawText(toWinAnsi(value), { x, y: yPos, font: opts.font ?? regular, size: opts.size ?? 10, color: opts.color ?? COLORS.text });
  };
  const textRight = (value: string, xRight: number, yPos: number, opts: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb> } = {}) => {
    const font = opts.font ?? regular;
    const size = opts.size ?? 10;
    text(value, xRight - font.widthOfTextAtSize(toWinAnsi(value), size), yPos, opts);
  };

  // Header: logo or business name on the left, invoice meta on the right.
  let headerBottom = y;
  if (logo) {
    try {
      const image = logo.type === "image/png" ? await pdf.embedPng(logo.bytes) : await pdf.embedJpg(logo.bytes);
      const scale = Math.min(140 / image.width, 48 / image.height, 1);
      page.drawImage(image, { x: PAGE.margin, y: y - image.height * scale, width: image.width * scale, height: image.height * scale });
      headerBottom = y - image.height * scale - 14;
    } catch {
      // An unreadable logo should never prevent the invoice from rendering.
    }
  }
  let leftY = headerBottom === y ? y - 14 : headerBottom;
  text(workspace.name, PAGE.margin, leftY, { font: bold, size: 13 });
  leftY -= 14;
  for (const line of [workspace.address, workspace.business_email, workspace.tax_id ? `Tax ID: ${workspace.tax_id}` : null]) {
    if (!line) continue;
    for (const wrapped of wrap(line, regular, 9, 260)) {
      text(wrapped, PAGE.margin, leftY, { size: 9, color: COLORS.muted });
      leftY -= 12;
    }
  }

  textRight("INVOICE", right, y - 16, { font: bold, size: 22, color: COLORS.accent });
  const meta: [string, string][] = [
    ["Invoice", invoice.number],
    ["Status", STATUS_LABELS[invoice.status]],
    ["Issued", formatDate(invoice.issue_date)],
    ["Due", formatDate(invoice.due_date)],
  ];
  let metaY = y - 38;
  for (const [label, value] of meta) {
    textRight(value, right, metaY, { font: bold, size: 9 });
    textRight(label, right - 110, metaY, { size: 9, color: COLORS.muted });
    metaY -= 13;
  }

  y = Math.min(leftY, metaY) - 18;

  // Bill to
  text("BILL TO", PAGE.margin, y, { font: bold, size: 8, color: COLORS.muted });
  y -= 14;
  text(client.name, PAGE.margin, y, { font: bold, size: 11 });
  y -= 13;
  for (const line of [client.company, client.email, client.address]) {
    if (!line) continue;
    for (const wrapped of wrap(line, regular, 9, 300)) {
      text(wrapped, PAGE.margin, y, { size: 9, color: COLORS.muted });
      y -= 12;
    }
  }
  y -= 16;

  // Line items table
  const cols = { description: PAGE.margin, qty: right - 210, unit: right - 90, amount: right };
  const drawTableHeader = () => {
    page.drawRectangle({ x: PAGE.margin - 6, y: y - 6, width: right - PAGE.margin + 12, height: 20, color: rgb(0.96, 0.96, 0.98) });
    text("DESCRIPTION", cols.description, y, { font: bold, size: 8, color: COLORS.muted });
    textRight("QTY", cols.qty, y, { font: bold, size: 8, color: COLORS.muted });
    textRight("UNIT PRICE", cols.unit, y, { font: bold, size: 8, color: COLORS.muted });
    textRight("AMOUNT", cols.amount, y, { font: bold, size: 8, color: COLORS.muted });
    y -= 22;
  };
  drawTableHeader();

  const ensureSpace = (needed: number) => {
    if (y - needed < PAGE.margin + 40) {
      page = pdf.addPage([PAGE.width, PAGE.height]);
      y = PAGE.height - PAGE.margin;
      drawTableHeader();
    }
  };

  for (const item of items) {
    const lines = wrap(item.description, regular, 10, cols.qty - cols.description - 60);
    ensureSpace(lines.length * 13 + 8);
    const rowTop = y;
    lines.forEach((line, index) => text(line, cols.description, rowTop - index * 13));
    textRight(Number(item.quantity).toLocaleString("en-US", { maximumFractionDigits: 2 }), cols.qty, rowTop);
    textRight(money(item.unit_price_cents), cols.unit, rowTop);
    textRight(money(item.amount_cents), cols.amount, rowTop);
    y = rowTop - lines.length * 13 - 6;
    page.drawLine({ start: { x: PAGE.margin - 6, y: y + 2 }, end: { x: right + 6, y: y + 2 }, thickness: 0.5, color: COLORS.line });
    y -= 8;
  }

  // Totals
  ensureSpace(110);
  y -= 6;
  const totals: [string, string, boolean][] = [["Subtotal", money(invoice.subtotal_cents), false]];
  if (invoice.discount_cents > 0) {
    const label = invoice.discount_type === "percent" ? `Discount (${Number(invoice.discount_value)}%)` : "Discount";
    totals.push([label, `-${money(invoice.discount_cents)}`, false]);
  }
  totals.push([`Tax (${Number(invoice.tax_rate)}%)`, money(invoice.tax_cents), false]);
  totals.push(["Total", money(invoice.total_cents), true]);
  if (invoice.amount_paid_cents > 0) {
    totals.push(["Paid", `-${money(invoice.amount_paid_cents)}`, false]);
    totals.push(["Amount due", money(Math.max(invoice.total_cents - invoice.amount_paid_cents, 0)), true]);
  }
  for (const [label, value, strong] of totals) {
    textRight(label, cols.unit, y, { font: strong ? bold : regular, size: strong ? 11 : 10, color: strong ? COLORS.text : COLORS.muted });
    textRight(value, cols.amount, y, { font: strong ? bold : regular, size: strong ? 11 : 10 });
    y -= strong ? 18 : 15;
  }

  // Notes and payment details
  const blocks: [string, string | null][] = [
    ["NOTES", invoice.notes],
    ["PAYMENT DETAILS", workspace.bank_details],
  ];
  for (const [title, body] of blocks) {
    if (!body) continue;
    const lines = wrap(body, regular, 9, right - PAGE.margin);
    ensureSpace(lines.length * 12 + 30);
    y -= 14;
    text(title, PAGE.margin, y, { font: bold, size: 8, color: COLORS.muted });
    y -= 13;
    for (const line of lines) {
      text(line, PAGE.margin, y, { size: 9 });
      y -= 12;
    }
  }

  const pages = pdf.getPages();
  pages.forEach((p, index) => {
    const label = toWinAnsi(`${invoice.number} - page ${index + 1} of ${pages.length}`);
    p.drawText(label, {
      x: PAGE.width - PAGE.margin - regular.widthOfTextAtSize(label, 8),
      y: PAGE.margin - 20,
      size: 8,
      font: regular,
      color: COLORS.muted,
    });
  });

  return pdf.save();
}
