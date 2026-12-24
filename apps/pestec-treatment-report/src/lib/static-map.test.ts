import { describe, expect, test } from 'bun:test';
import { decodePng, encodePng, renderStaticMap, tilesFor, worldPixel, type Rgb } from './static-map';

// 3 by 2, palette colours red, green, blue and a fully transparent black. Row 1 is unfiltered, row 2 uses the Sub filter.
const PALETTE_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAMAAACqqpYoAAAADFBMVEX/AAAA/wAAAP8AAAD7vkbkAAAABHRSTlP///8AQCqp9AAAABBJREFUeJxjYGBkYmT+xwgAAiIBBxJu5igAAAAASUVORK5CYII=';
// Made with zlib: the kinds of PNG the tile server sends for a tile with few colours.
// 256 by 256, 1 bit, one palette colour. 103 bytes, the size of OpenStreetMap's tile for open water.
const WATER_TILE = 'iVBORw0KGgoAAAANSUhEUgAAAQAAAAEAAQMAAABmvDolAAAAA1BMVEWq09/P7Lz1AAAAH0lEQVR42u3BAQ0AAADCoPdPbQ43oAAAAAAAAAAAvg0hAAABYOSdlwAAAABJRU5ErkJggg==';
// 5 by 3, 4 bits. Palette red, green, blue, white, black. Rows use no filter, Sub and Up.
const FOUR_BIT_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAUAAAADBAMAAACpGNjLAAAAD1BMVEX/AAAA/wAAAP////8AAAAr9b0sAAAAFElEQVR42mNgVHZgdL53n+mcsgIAEfkDecYikKQAAAAASUVORK5CYII=';
// 5 by 1, 2-bit grey: 0, 1, 2, 3, 0.
const TWO_BIT_GREY_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAUAAAABAgAAAAB5JSOOAAAAC0lEQVR42mOQZgAAADkAHP1IYGsAAAAASUVORK5CYII=';
// 1 by 1, 16-bit RGB.
const SIXTEEN_BIT_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABEAIAAADA54+dAAAAC0lEQVR42mNgAAMAAAcAASEi2xMAAAAASUVORK5CYII=';
const bytes = (base64: string) => Uint8Array.from(atob(base64), char => char.charCodeAt(0));
const at = (image: Rgb, x: number, y: number) => [...image.pixels.subarray((y * image.width + x) * 3, (y * image.width + x) * 3 + 3)];

describe('PNG', () => {
  test('reads a palette PNG like the ones OpenStreetMap serves, with transparency on white', async () => {
    const image = await decodePng(bytes(PALETTE_PNG));
    expect([image.width, image.height]).toEqual([3, 2]);
    expect([at(image, 0, 0), at(image, 1, 0), at(image, 2, 0)]).toEqual([[255, 0, 0], [0, 255, 0], [0, 0, 255]]);
    expect([at(image, 0, 1), at(image, 1, 1), at(image, 2, 1)]).toEqual([[255, 255, 255], [0, 255, 0], [0, 0, 255]]);
  });

  test('writes RGB that reads back the same', async () => {
    const pixels = Uint8Array.from({ length: 5 * 4 * 3 }, (_, i) => (i * 37) % 256);
    const png = await encodePng({ width: 5, height: 4, pixels });
    expect([...png.subarray(1, 4)]).toEqual([80, 78, 71]);
    const back = await decodePng(png);
    expect([back.width, back.height]).toEqual([5, 4]);
    expect([...back.pixels]).toEqual([...pixels]);
  });

  test('reads a tile with few colours, which has several pixels to a byte', async () => {
    const water = await decodePng(bytes(WATER_TILE));
    expect([water.width, water.height]).toEqual([256, 256]);
    for (const [x, y] of [[0, 0], [255, 0], [7, 100], [8, 100], [255, 255]]) expect(at(water, x, y)).toEqual([170, 211, 223]);

    const four = await decodePng(bytes(FOUR_BIT_PNG));
    const [red, green, blue, white, black] = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 255], [0, 0, 0]];
    const row = (image: Rgb, y: number) => Array.from({ length: image.width }, (_, x) => at(image, x, y));
    expect(row(four, 0)).toEqual([red, green, blue, white, black]);
    expect(row(four, 1)).toEqual([black, white, blue, green, red]);
    expect(row(four, 2)).toEqual([green, green, black, black, blue]);

    const grey = await decodePng(bytes(TWO_BIT_GREY_PNG));
    expect(row(grey, 0)).toEqual([[0, 0, 0], [85, 85, 85], [170, 170, 170], [255, 255, 255], [0, 0, 0]]);
  });

  test('refuses a PNG with more than 8 bits', async () => {
    await expect(decodePng(bytes(SIXTEEN_BIT_PNG))).rejects.toThrow('8 bits or fewer');
  });

  test('refuses what is not a PNG', async () => {
    await expect(decodePng(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).rejects.toThrow('Not a PNG');
  });
});

describe('tiles', () => {
  test('puts a pin on the right tile', () => {
    // City Hall, San Francisco, at zoom 17.
    const { x, y } = worldPixel(37.7793, -122.4193, 17);
    expect([Math.floor(x / 256), Math.floor(y / 256)]).toEqual([20964, 50660]);
  });

  test('needs at most 4 tiles for a 256 by 192 picture', () => {
    const { tiles } = tilesFor(37.7793, -122.4193, { width: 256, height: 192, zoom: 17 });
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.length).toBeLessThanOrEqual(4);
  });
});

describe('renderStaticMap', () => {
  test('lines the tiles up exactly, so streets meet across tile edges', async () => {
    // Every tile pixel says where it is on the world map, so each picture pixel must say its own place.
    const size = { width: 256, height: 192, zoom: 17 };
    const code = (wx: number, wy: number) => [wx % 251, wy % 241, (wx + wy) % 239];
    const { left, top } = tilesFor(37.7528, -122.4091, size);
    const png = await renderStaticMap(37.7528, -122.4091, size, async (_zoom, tx, ty) => {
      const pixels = new Uint8Array(256 * 256 * 3);
      for (let y = 0; y < 256; y += 1) for (let x = 0; x < 256; x += 1) pixels.set(code(tx * 256 + x, ty * 256 + y), (y * 256 + x) * 3);
      return encodePng({ width: 256, height: 256, pixels });
    });
    const image = await decodePng(png);
    for (const [x, y] of [[0, 0], [255, 0], [0, 191], [255, 191], [40, 150], [200, 20]]) expect(at(image, x, y)).toEqual(code(left + x, top + y));
  });

  test('draws a pin on the shoreline, where one tile is open water', async () => {
    // Pier 39. The tile server sends its 1-bit water tile for the Bay beside it.
    const size = { width: 256, height: 192, zoom: 17 };
    const { left, top, tiles } = tilesFor(37.8087, -122.4098, size);
    const land = await encodePng({ width: 256, height: 256, pixels: new Uint8Array(256 * 256 * 3).fill(200) });
    const wet = tiles[0];
    const png = await renderStaticMap(37.8087, -122.4098, size, async (_zoom, x, y) => (x === wet.x && y === wet.y ? bytes(WATER_TILE) : land));
    const image = await decodePng(png);
    // A corner of the picture that falls on the water tile, away from the pin in the middle.
    const x = Math.max(0, wet.x * 256 - left);
    const y = Math.max(0, wet.y * 256 - top);
    expect(at(image, x, y)).toEqual([170, 211, 223]);
  });

  test('crops grey tiles to size and draws a red dot in the middle', async () => {
    const grey = await encodePng({ width: 256, height: 256, pixels: new Uint8Array(256 * 256 * 3).fill(200) });
    const asked: string[] = [];
    const png = await renderStaticMap(37.7793, -122.4193, { width: 256, height: 192, zoom: 17 }, async (zoom, x, y) => {
      asked.push(`${zoom}/${x}/${y}`);
      return grey;
    });
    const image = await decodePng(png);
    expect([image.width, image.height]).toEqual([256, 192]);
    expect(asked.every(tile => tile.startsWith('17/'))).toBe(true);
    expect(at(image, 2, 2)).toEqual([200, 200, 200]);
    const middle = at(image, 128, 96);
    expect(middle[0]).toBeGreaterThan(200);
    expect(middle[1]).toBeLessThan(80);
  });
});
