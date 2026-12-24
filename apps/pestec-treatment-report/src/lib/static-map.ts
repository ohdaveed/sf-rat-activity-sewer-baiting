// Draws the small map picture for notice emails: OpenStreetMap tiles around a pin, cropped, with a red dot on
// the pin, as a PNG. Workers have no canvas, so this reads and writes PNG itself with the built-in
// DecompressionStream and CompressionStream. It reads the non-interlaced PNGs that OpenStreetMap serves: 8 bits, or
// fewer for a tile with few colours (a tile of open water is 1 bit).

export type Rgb = { width: number; height: number; pixels: Uint8Array };
export type TileFetcher = (zoom: number, x: number, y: number) => Promise<Uint8Array>;

const TILE = 256;
const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

async function run(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const body = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(body).arrayBuffer());
}

const readUint32 = (bytes: Uint8Array, at: number) => ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;

function paeth(left: number, up: number, upLeft: number) {
  const guess = left + up - upLeft;
  const toLeft = Math.abs(guess - left);
  const toUp = Math.abs(guess - up);
  const toUpLeft = Math.abs(guess - upLeft);
  if (toLeft <= toUp && toLeft <= toUpLeft) return left;
  return toUp <= toUpLeft ? up : upLeft;
}

/** Reads a PNG into RGB pixels. Grey, RGB, palette and RGBA at 8 bits, and grey and palette at 1, 2 or 4; transparent pixels become white. */
export async function decodePng(bytes: Uint8Array): Promise<Rgb> {
  if (!SIGNATURE.every((value, index) => bytes[index] === value)) throw new Error('Not a PNG');
  let width = 0;
  let height = 0;
  let colorType = -1;
  let depth = 8;
  let palette: Uint8Array = new Uint8Array(0);
  let alpha: Uint8Array = new Uint8Array(0);
  const data: Uint8Array[] = [];
  for (let at = 8; at + 8 <= bytes.length;) {
    const length = readUint32(bytes, at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const chunk = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      width = readUint32(chunk, 0);
      height = readUint32(chunk, 4);
      depth = chunk[8];
      colorType = chunk[9];
      // Below 8 bits a pixel is one grey value or one palette number, several to a byte.
      const packed = (depth === 1 || depth === 2 || depth === 4) && (colorType === 0 || colorType === 3);
      if ((depth !== 8 && !packed) || chunk[12] !== 0) throw new Error('Only non-interlaced PNGs of 8 bits or fewer are supported');
    } else if (type === 'PLTE') palette = chunk;
    else if (type === 'tRNS') alpha = chunk;
    else if (type === 'IDAT') data.push(chunk);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[colorType];
  if (!width || !height || !channels) throw new Error('Unsupported PNG');

  const joined = new Uint8Array(data.reduce((sum, chunk) => sum + chunk.length, 0));
  data.reduce((at, chunk) => (joined.set(chunk, at), at + chunk.length), 0);
  const raw = await run(joined, new DecompressionStream('deflate'));

  const stride = depth === 8 ? width * channels : Math.ceil((width * depth) / 8);
  // Filters work on whole bytes: the byte one pixel back, or the byte before when pixels share bytes.
  const step = depth === 8 ? channels : 1;
  const rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const source = y * (stride + 1) + 1;
    const row = y * stride;
    for (let i = 0; i < stride; i += 1) {
      const left = i >= step ? rows[row + i - step] : 0;
      const up = y ? rows[row - stride + i] : 0;
      const upLeft = y && i >= step ? rows[row - stride + i - step] : 0;
      const value = raw[source + i];
      rows[row + i] = (filter === 0 ? value
        : filter === 1 ? value + left
          : filter === 2 ? value + up
            : filter === 3 ? value + ((left + up) >> 1)
              : value + paeth(left, up, upLeft)) & 0xff;
    }
  }

  const pixels = new Uint8Array(width * height * 3);
  const onWhite = (value: number, opacity: number) => Math.round((value * opacity + 255 * (255 - opacity)) / 255);
  const most = (1 << depth) - 1;
  /** A pixel's value below 8 bits. The leftmost pixel of a row is in the high bits of its first byte. */
  const packedAt = (p: number) => {
    const bit = (p % width) * depth;
    return (rows[Math.floor(p / width) * stride + (bit >> 3)] >> (8 - depth - (bit & 7))) & most;
  };
  for (let p = 0; p < width * height; p += 1) {
    let rgb: [number, number, number];
    let opacity = 255;
    const at = p * channels;
    if (colorType === 3) {
      const index = depth === 8 ? rows[at] : packedAt(p);
      rgb = [palette[index * 3], palette[index * 3 + 1], palette[index * 3 + 2]];
      if (index < alpha.length) opacity = alpha[index];
    } else if (colorType === 0 || colorType === 4) {
      const grey = depth === 8 ? rows[at] : Math.round((packedAt(p) * 255) / most);
      rgb = [grey, grey, grey];
      if (colorType === 4) opacity = rows[at + 1];
    } else {
      rgb = [rows[at], rows[at + 1], rows[at + 2]];
      if (colorType === 6) opacity = rows[at + 3];
    }
    pixels[p * 3] = onWhite(rgb[0], opacity);
    pixels[p * 3 + 1] = onWhite(rgb[1], opacity);
    pixels[p * 3 + 2] = onWhite(rgb[2], opacity);
  }
  return { width, height, pixels };
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** Writes RGB pixels as a PNG, each row filtered against the one above, which suits maps. */
export async function encodePng({ width, height, pixels }: Rgb) {
  const stride = width * 3;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 2;
    for (let i = 0; i < stride; i += 1) {
      const up = y ? pixels[(y - 1) * stride + i] : 0;
      raw[y * (stride + 1) + 1 + i] = (pixels[y * stride + i] - up) & 0xff;
    }
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 2, 0, 0, 0], 8);
  const parts = [new Uint8Array(SIGNATURE), chunk('IHDR', header), chunk('IDAT', await run(raw, new CompressionStream('deflate'))), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  parts.reduce((at, part) => (out.set(part, at), at + part.length), 0);
  return out;
}

/** Where a pin falls on the whole world map at this zoom, in pixels from the top left. */
export function worldPixel(latitude: number, longitude: number, zoom: number) {
  const size = TILE * 2 ** zoom;
  const sin = Math.sin((latitude * Math.PI) / 180);
  return {
    x: ((longitude + 180) / 360) * size,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
  };
}

/** The tiles a picture of this size centred on the pin needs, left to right and top to bottom. */
export function tilesFor(latitude: number, longitude: number, { width, height, zoom }: { width: number; height: number; zoom: number }) {
  const centre = worldPixel(latitude, longitude, zoom);
  const left = Math.round(centre.x - width / 2);
  const top = Math.round(centre.y - height / 2);
  const tiles: Array<{ x: number; y: number }> = [];
  for (let y = Math.floor(top / TILE); y <= Math.floor((top + height - 1) / TILE); y += 1) {
    for (let x = Math.floor(left / TILE); x <= Math.floor((left + width - 1) / TILE); x += 1) tiles.push({ x, y });
  }
  return { left, top, tiles };
}

/** A red dot with a white ring on the pin, with soft edges. */
function drawPin(image: Rgb, cx: number, cy: number) {
  const ring = 9;
  const dot = 6.5;
  for (let y = Math.floor(cy - ring - 2); y <= Math.ceil(cy + ring + 2); y += 1) {
    for (let x = Math.floor(cx - ring - 2); x <= Math.ceil(cx + ring + 2); x += 1) {
      if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
      const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const at = (y * image.width + x) * 3;
      const paint = (color: readonly number[], cover: number) => {
        for (let c = 0; c < 3; c += 1) image.pixels[at + c] = Math.round(image.pixels[at + c] * (1 - cover) + color[c] * cover);
      };
      paint([51, 51, 51], Math.max(0, Math.min(1, ring + 1.5 - distance)) * 0.35);
      paint([255, 255, 255], Math.max(0, Math.min(1, ring + 0.5 - distance)));
      paint([217, 48, 37], Math.max(0, Math.min(1, dot + 0.5 - distance)));
    }
  }
}

/** The finished picture: the tiles around the pin, cropped to size, with the pin drawn in the middle. */
export async function renderStaticMap(latitude: number, longitude: number, size: { width: number; height: number; zoom: number }, fetchTile: TileFetcher) {
  const { left, top, tiles } = tilesFor(latitude, longitude, size);
  const images = await Promise.all(tiles.map(tile => fetchTile(size.zoom, tile.x, tile.y).then(decodePng)));
  const image: Rgb = { width: size.width, height: size.height, pixels: new Uint8Array(size.width * size.height * 3).fill(255) };
  tiles.forEach((tile, index) => {
    const source = images[index];
    if (source.width !== TILE || source.height !== TILE) throw new Error('Unexpected tile size');
    for (let sy = 0; sy < TILE; sy += 1) {
      const y = tile.y * TILE + sy - top;
      if (y < 0 || y >= size.height) continue;
      const fromX = Math.max(0, left - tile.x * TILE);
      const toX = Math.min(TILE, left + size.width - tile.x * TILE);
      if (toX <= fromX) continue;
      const x = tile.x * TILE + fromX - left;
      image.pixels.set(source.pixels.subarray((sy * TILE + fromX) * 3, (sy * TILE + toX) * 3), (y * size.width + x) * 3);
    }
  });
  const centre = worldPixel(latitude, longitude, size.zoom);
  drawPin(image, centre.x - left, centre.y - top);
  return encodePng(image);
}
