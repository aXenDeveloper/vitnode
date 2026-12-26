import type { Shift } from "../model";

import { interval } from "../calendar";
const safe = (v: string) => (/^[=+@\-\s]/.test(v) ? "'" + v : v);
const xml = (v: string) =>
  v
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .split("")
    .filter(
      ch => ch.charCodeAt(0) >= 32 || ch === "\t" || ch === "\n" || ch === "\r",
    )
    .join("");
export const csv = (rows: string[][]) =>
  "\ufeff" +
  rows
    .map(r => r.map(v => '"' + safe(v).replaceAll('"', '""') + '"').join(";"))
    .join("\r\n");
export const workbook = async (rows: string[][]) => {
  const { zipSync, strToU8 } = await import("fflate");
  const ns = "http://schemas.openxmlformats.org/",
    rel = ns + "officeDocument/2006/relationships",
    sheet = ns + "spreadsheetml/2006/main";
  const link = (type: string, target: string) =>
    strToU8(
      `<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${target}"/></Relationships>`,
    );
  return zipSync({
    "[Content_Types].xml": strToU8(
      `<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    ),
    "_rels/.rels": link("officeDocument", "xl/workbook.xml"),
    "xl/workbook.xml": strToU8(
      `<workbook xmlns="${sheet}" xmlns:r="${rel}"><sheets><sheet name="HR" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": link("worksheet", "worksheets/sheet1.xml"),
    "xl/worksheets/sheet1.xml": strToU8(
      `<worksheet xmlns="${sheet}"><sheetData>${rows.map(r => "<row>" + r.map(v => '<c t="inlineStr"><is><t>' + xml(v) + "</t></is></c>").join("") + "</row>").join("")}</sheetData></worksheet>`,
    ),
  }).slice().buffer;
};
export const exportRows = async (
  name: string,
  format: "xlsx" | "csv",
  rows: string[][],
) =>
  download(
    name + "." + format,
    format === "csv" ? csv(rows) : await workbook(rows),
  );
export const download = (name: string, data: BlobPart) => {
  const a = document.createElement("a");
  a.download = name;
  const url = URL.createObjectURL(new Blob([data]));
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const stamp = (ms: number) =>
  new Date(ms)
    .toISOString()
    .replaceAll("-", "")
    .replaceAll(":", "")
    .split(".")[0] + "Z";
export const calendar = (shifts: Shift[], zone: string) =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//VitNode//HR//EN",
    ...shifts.flatMap(s => {
      const [a, b] = interval(s, zone);
      return [
        "BEGIN:VEVENT",
        "UID:" + s.id + "@vitnode.hr",
        "DTSTAMP:" + stamp(Date.now()),
        "DTSTART:" + stamp(a * 60000),
        "DTEND:" + stamp(b * 60000),
        "SUMMARY:" + s.code,
        "END:VEVENT",
      ];
    }),
    "END:VCALENDAR",
    "",
  ].join("\r\n");
