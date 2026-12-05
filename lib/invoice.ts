import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { businessZone, type Enquiry } from "./records";

const pageWidth = 595.28;
const pageHeight = 841.89;
const ink = rgb(0.12, 0.13, 0.2);
const muted = rgb(0.39, 0.4, 0.48);
const border = rgb(0.88, 0.88, 0.92);
const accent = rgb(0.31, 0.26, 0.78);

function safeText(value: string, font: PDFFont, size: number, maxWidth: number) {
  let text = value;
  while (text.length > 3 && font.widthOfTextAtSize(text, size) > maxWidth)
    text = `${text.slice(0, -4)}...`;
  return text;
}
function money(value: number) {
  return `INR ${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}`;
}
function dateText(value: string) {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: businessZone }).format(
    new Date(value),
  );
}

export async function createInvoicePdf(record: Enquiry) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Invoice - ${record.title}`);
  pdf.setSubject(`Room pricing invoice for ${record.customer.name}`);
  pdf.setCreator("Fieldwork Manager");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([pageWidth, pageHeight]);
  const drawText = (
    text: string,
    x: number,
    y: number,
    size: number,
    font = regular,
    color = ink,
    maxWidth = pageWidth - x - 48,
  ) => {
    page.drawText(safeText(text, font, size, maxWidth), { x, y, size, font, color });
  };
  const drawRight = (
    text: string,
    right: number,
    y: number,
    size: number,
    font = regular,
    color = ink,
  ) => {
    page.drawText(text, { x: right - font.widthOfTextAtSize(text, size), y, size, font, color });
  };
  const invoiceNumber = `FW-${record._id.slice(-8).toUpperCase()}`;
  const invoiceDate = dateText(new Date().toISOString());
  const total = record.rooms.reduce((sum, room) => sum + (Number(room.price) || 0), 0);

  page.drawRectangle({
    x: 0,
    y: pageHeight - 116,
    width: pageWidth,
    height: 116,
    color: rgb(0.96, 0.95, 1),
  });
  drawText("FIELDWORK MANAGER", 48, 785, 11, bold, accent);
  drawText("INVOICE", 48, 744, 26, bold);
  drawRight(invoiceNumber, pageWidth - 48, 780, 10, bold, muted);
  drawRight(`Issued ${invoiceDate}`, pageWidth - 48, 762, 9, regular, muted);

  drawText("BILL TO", 48, 694, 8, bold, muted);
  drawText(record.customer.name, 48, 675, 13, bold);
  drawText(record.customer.phone, 48, 658, 9, regular, muted);
  if (record.customer.email) drawText(record.customer.email, 48, 643, 9, regular, muted);
  const address = [record.customer.address, record.customer.area, record.customer.district]
    .filter(Boolean)
    .join(", ");
  if (address) drawText(address, 48, record.customer.email ? 628 : 643, 9, regular, muted, 330);
  drawRight("ENQUIRY", pageWidth - 48, 694, 8, bold, muted);
  drawRight(record.title, pageWidth - 48, 675, 10, bold);
  if (record.visitDate)
    drawRight(`Visit ${dateText(record.visitDate)}`, pageWidth - 48, 658, 9, regular, muted);

  page.drawRectangle({
    x: 48,
    y: 597,
    width: pageWidth - 96,
    height: 24,
    color: rgb(0.96, 0.96, 0.98),
  });
  drawText("ROOM / SERVICE", 56, 605, 8, bold, muted);
  drawText("MEASUREMENTS", 300, 605, 8, bold, muted);
  drawRight("PRICE", pageWidth - 56, 605, 8, bold, muted);
  page.drawLine({
    start: { x: 48, y: 597 },
    end: { x: pageWidth - 48, y: 597 },
    thickness: 0.7,
    color: border,
  });

  let rowY = 578;
  for (const room of record.rooms) {
    drawText(room.name, 56, rowY, 9, bold, ink, 225);
    drawText(`${room.length} x ${room.width} ft`, 300, rowY, 8.5, regular, muted, 125);
    drawRight(money(Number(room.price) || 0), pageWidth - 56, rowY, 9, regular);
    page.drawLine({
      start: { x: 48, y: rowY - 7 },
      end: { x: pageWidth - 48, y: rowY - 7 },
      thickness: 0.45,
      color: border,
    });
    rowY -= 15;
  }
  if (record.rooms.length === 0)
    drawText("No rooms were listed for this enquiry.", 56, rowY, 9, regular, muted);

  const totalY = Math.max(92, rowY - 25);
  page.drawLine({
    start: { x: 340, y: totalY + 18 },
    end: { x: pageWidth - 48, y: totalY + 18 },
    thickness: 0.8,
    color: border,
  });
  drawText("TOTAL", 350, totalY, 10, bold);
  drawRight(money(total), pageWidth - 56, totalY, 12, bold, accent);
  page.drawText("Generated from saved per-room pricing.", {
    x: 48,
    y: 42,
    size: 8,
    font: regular,
    color: muted,
  });

  return pdf.save();
}

export async function downloadInvoice(record: Enquiry) {
  const bytes = await createInvoicePdf(record);
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const invoiceNumber = `FW-${record._id.slice(-8).toUpperCase()}`;
  const filename =
    record.customer.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "customer";
  link.href = url;
  link.download = `invoice-${filename}-${invoiceNumber.toLowerCase()}.pdf`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
