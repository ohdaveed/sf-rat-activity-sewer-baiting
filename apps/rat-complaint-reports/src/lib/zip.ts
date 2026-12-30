// A small ZIP writer for files that are already compressed, such as pictures. It stores them as they are.

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let bit = 0; bit < 8; bit += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

export function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** 1980-01-01, the earliest date a ZIP can hold. The date is in the ZIP's own name instead. */
const DOS_DATE = 0x21;

/** `parts` are 2-byte numbers, or 4-byte ones when wrapped in an array. ZIP numbers are little-endian. */
function header(parts: Array<number | [number]>) {
  const view = new DataView(new ArrayBuffer(parts.reduce<number>((size, part) => size + (Array.isArray(part) ? 4 : 2), 0)));
  let at = 0;
  for (const part of parts) {
    if (Array.isArray(part)) { view.setUint32(at, part[0], true); at += 4; } else { view.setUint16(at, part, true); at += 2; }
  }
  return new Uint8Array(view.buffer);
}

/** Names must be plain ASCII. */
export function zipFiles(files: Array<{ name: string; bytes: Uint8Array }>): Uint8Array<ArrayBuffer> {
  const body: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  for (const { name, bytes } of files) {
    const nameBytes = new TextEncoder().encode(name);
    // Version, flags, method (0 = stored), time, date, checksum, two sizes, name length, extra length.
    const shared: Array<number | [number]> = [20, 0, 0, 0, DOS_DATE, [crc32(bytes)], [bytes.length], [bytes.length], nameBytes.length, 0];
    const local = header([[0x04034b50], ...shared]);
    directory.push(header([[0x02014b50], 20, ...shared, 0, 0, 0, [0], [offset]]), nameBytes);
    body.push(local, nameBytes, bytes);
    offset += local.length + nameBytes.length + bytes.length;
  }
  const directorySize = directory.reduce((size, part) => size + part.length, 0);
  const all = [...body, ...directory, header([[0x06054b50], 0, 0, files.length, files.length, [directorySize], [offset], 0])];
  const zip = new Uint8Array(all.reduce((size, part) => size + part.length, 0));
  let at = 0;
  for (const part of all) { zip.set(part, at); at += part.length; }
  return zip;
}
