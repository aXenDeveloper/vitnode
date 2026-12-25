import { deflateSync } from "node:zlib";

/** Made here, so the fixture needs no downloads and shows nobody's photo. */

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;

  return c >>> 0;
});

const crc = (bytes: Buffer): number => {
  let c = 0xffffffff;
  for (const byte of bytes) c = (crcTable[(c ^ byte) & 255] ?? 0) ^ (c >>> 8);

  return (c ^ 0xffffffff) >>> 0;
};

const chunk = (type: string, data: Buffer): Buffer => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc(body));

  return Buffer.concat([length, body, sum]);
};

type Color = [number, number, number];

/** A flat drawing of a shelf with a dripper, a kettle and a cup, 960×640. */
export const stationPhoto = (): Uint8Array<ArrayBuffer> => {
  const [width, height] = [960, 640];
  const colorAt = (x: number, y: number): Color => {
    const inside = (cx: number, cy: number, rx: number, ry: number) =>
      ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;
    if (y > 470 && y < 500) return [140, 94, 60];
    if (y >= 500) return [226, 212, 194];
    // Dripper on a server.
    if (y > 230 && y < 320 && Math.abs(x - 270) < 90 - (y - 230) * 0.7)
      return [248, 246, 242];
    if (inside(270, 400, 78, 72))
      return y > 400 ? [88, 52, 34] : [205, 222, 226];
    // Kettle with a handle.
    if (y > 330 && y < 470 && Math.abs(x - 520) < 62 + (y - 330) * 0.25)
      return [52, 60, 68];
    if (inside(630, 390, 48, 56) && !inside(630, 390, 32, 40))
      return [52, 60, 68];
    // Cup.
    if (y > 390 && y < 470 && Math.abs(x - 780) < 56 - (y - 390) * 0.2)
      return [214, 110, 74];
    if (inside(840, 425, 24, 24) && !inside(840, 425, 13, 13))
      return [214, 110, 74];
    // Window light on the wall.
    if (x > 90 && x < 880 && y > 50 && y < 200 && (x + y) % 330 < 240)
      return [250, 238, 214];

    return [236, 222, 200];
  };
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      raw.set(colorAt(x, y), y * (width * 3 + 1) + 1 + x * 3);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);

  return new Uint8Array(
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
};

/** One page with the meetup recipe. */
export const recipePdf = (): Uint8Array<ArrayBuffer> => {
  const text = [
    "BT /F1 22 Tf 60 720 Td (Meetup recipe) Tj ET",
    "BT /F1 13 Tf 60 690 Td (15 g coffee, 250 g water, 96 C) Tj ET",
    "BT /F1 13 Tf 60 670 Td (Bloom 45 s, three pours, done by 2:50) Tj ET",
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${String(text.length)} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let file = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const at = file.length;
    file += `${String(index + 1)} 0 obj\n${object}\nendobj\n`;

    return at;
  });
  const start = file.length;
  file += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`;
  for (const at of offsets)
    file += `${String(at).padStart(10, "0")} 00000 n \n`;
  file += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(start)}\n%%EOF\n`;

  return new Uint8Array(Buffer.from(file, "latin1"));
};
