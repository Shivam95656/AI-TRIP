import PDFDocument from "pdfkit";
import type { Expense, Trip } from "@tripai/shared";
import { formatMoney, destinations } from "@tripai/shared";
export function csvCell(value: string | number) {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
export function expenseCsv(expenses: Expense[]) {
  return (
    "\uFEFF" +
    [
      [
        "Date",
        "Description",
        "Category",
        "Amount (minor units)",
        "Currency",
        "Paid by",
        "Participants",
      ],
      ...expenses.map((e) => [
        e.date,
        e.title,
        e.category,
        e.amountMinor,
        e.currency,
        e.paidBy,
        e.participants.join("; "),
      ]),
    ]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n")
  );
}
const escapeIcs = (value: string) =>
  value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
const fold = (line: string) => {
  const parts: string[] = [];
  let current = "";
  for (const char of line) {
    if (Buffer.byteLength(current + char) > 73) {
      parts.push(current);
      current = " " + char;
    } else current += char;
  }
  parts.push(current);
  return parts.join("\r\n");
};
export function calendarIcs(trip: Trip) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TripAI//Travel Companion//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  for (const day of trip.itinerary?.days || [])
    for (const a of day.activities) {
      const destination = destinations.find((d) =>
        a.location.toLowerCase().includes(d.name.toLowerCase()),
      );
      const tz = destination?.timezone;
      const start = new Date(`${day.date}T${a.startTime}:00Z`),
        end = new Date(start.getTime() + a.durationMinutes * 60000);
      const local = (d: Date) =>
        d.toISOString().replace(/[-:]/g, "").slice(0, 15);
      lines.push(
        "BEGIN:VEVENT",
        `UID:${a.id}@tripai.local`,
        `DTSTAMP:${local(new Date())}Z`,
        `DTSTART${tz ? `;TZID=${tz}` : ""}:${local(start)}`,
        `DTEND${tz ? `;TZID=${tz}` : ""}:${local(end)}`,
        `SUMMARY:${escapeIcs(a.title)}`,
        `DESCRIPTION:${escapeIcs(a.description + (tz ? "" : "\nTime is floating local time. Confirm destination timezone."))}`,
        `LOCATION:${escapeIcs(a.location)}`,
        "END:VEVENT",
      );
    }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
export async function tripPdf(
  trip: Trip,
  expenses?: Expense[],
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ size: "A4", margin: 48, bufferPages: true });
    const chunks: Buffer[] = [];
    pdf.on("data", (c) => chunks.push(c));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);
    pdf
      .fillColor("#156b53")
      .fontSize(15)
      .text("TripAI / INTELLIGENT TRAVEL COMPANION");
    pdf.moveDown().fillColor("#142b25").fontSize(28).text(trip.title);
    pdf
      .moveDown(0.5)
      .fontSize(11)
      .fillColor("#52625b")
      .text(
        `${trip.plan.startDate} - ${trip.plan.endDate} | ${trip.plan.travellers} travellers`,
      );
    pdf
      .moveDown()
      .text(
        "Planning estimates only. Confirm all prices, access, opening hours and bookings directly.",
      );
    if (expenses) {
      pdf.moveDown().fillColor("#142b25").fontSize(18).text("Expense report");
      for (const e of expenses)
        pdf
          .moveDown(0.6)
          .fontSize(11)
          .text(
            `${e.date} | ${e.title} | ${formatMoney(e.amountMinor, e.currency)} | Paid by ${e.paidBy}`,
          );
    } else {
      pdf
        .moveDown()
        .fontSize(11)
        .text(trip.itinerary?.overview || "This itinerary is still a draft.");
      for (const day of trip.itinerary?.days || []) {
        pdf
          .moveDown()
          .fillColor("#156b53")
          .fontSize(17)
          .text(`${day.date} - ${day.title}`);
        for (const a of day.activities) {
          pdf
            .moveDown(0.6)
            .fillColor("#142b25")
            .fontSize(12)
            .text(`${a.startTime}  ${a.title} (${a.durationMinutes} min)`);
          pdf
            .fontSize(10)
            .fillColor("#52625b")
            .text(
              `${a.description}\nEstimate: ${formatMoney(a.estimatedCostMinor, trip.plan.currency)}`,
            );
        }
      }
      pdf.moveDown().fontSize(15).text("Packing checklist");
      pdf
        .fontSize(10)
        .text(
          (trip.itinerary?.packing || []).map((s) => `[ ] ${s}`).join("\n"),
        );
      pdf.moveDown().text("Sources");
      for (const s of trip.itinerary?.sources || [])
        pdf.fontSize(9).text(`${s.title}: ${s.url}`, { link: s.url });
    }
    const range = pdf.bufferedPageRange();
    for (let p = range.start; p < range.start + range.count; p++) {
      pdf.switchToPage(p);
      pdf
        .fontSize(8)
        .fillColor("#52625b")
        .text(`TripAI | ${p + 1} / ${range.count}`, 48, 790, {
          lineBreak: false,
        });
    }
    pdf.end();
  });
}
