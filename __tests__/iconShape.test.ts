/* eslint-disable no-bitwise -- binary image parsing */
import {zlibSync} from 'fflate';
import {classifyIconBytes} from '../src/utils/iconShape';

const crcTable = Array.from({length: 256}, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return c >>> 0;
});
const crc = (bytes: number[]) => {
  let c = 0xffffffff;
  for (const b of bytes) {
    c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
};
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const chunk = (type: string, data: number[]) => {
  const t = [...type].map(ch => ch.charCodeAt(0));
  return [...u32(data.length), ...t, ...data, ...u32(crc([...t, ...data]))];
};

/** Builds a real PNG. pixel(x, y) returns the channel values for one pixel. */
const png = (size: number, colorType: 2 | 6, pixel: (x: number, y: number) => number[]) => {
  const raw: number[] = [];
  for (let y = 0; y < size; y++) {
    raw.push(y % 2); // alternate filters "none" and "sub" to exercise unfiltering
    let prev = new Array(colorType === 6 ? 4 : 3).fill(0);
    for (let x = 0; x < size; x++) {
      const px = pixel(x, y);
      raw.push(...(y % 2 ? px.map((v, i) => (v - prev[i] + 256) & 255) : px));
      prev = px;
    }
  }
  const ihdr = [...u32(size), ...u32(size), 8, colorType, 0, 0, 0];
  return new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10,
    ...chunk('IHDR', ihdr),
    ...chunk('IDAT', Array.from(zlibSync(new Uint8Array(raw)))),
    ...chunk('IEND', []),
  ]);
};

const u32le = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const u16le = (n: number) => [n & 255, (n >>> 8) & 255];

/** An .ico holding one 32-bit bitmap (bottom-up BGRA rows plus an AND mask). */
const icoBitmap = (size: number, alpha: (x: number, y: number) => number) => {
  const pixels: number[] = [];
  for (let y = size - 1; y >= 0; y--) {
    for (let x = 0; x < size; x++) {
      pixels.push(0, 100, 255, alpha(x, y));
    }
  }
  const maskRow = Math.ceil(size / 32) * 4;
  const mask = new Array(maskRow * size).fill(0);
  const dib = [...u32le(40), ...u32le(size), ...u32le(size * 2), ...u16le(1), ...u16le(32), ...new Array(24).fill(0)];
  const image = [...dib, ...pixels, ...mask];
  return new Uint8Array([
    0, 0, 1, 0, 1, 0,
    size, size, 0, 0, ...u16le(1), ...u16le(32), ...u32le(image.length), ...u32le(22),
    ...image,
  ]);
};

/** An .ico wrapping a PNG image. */
const icoPng = (pngBytes: Uint8Array) =>
  new Uint8Array([
    0, 0, 1, 0, 1, 0,
    0, 0, 0, 0, ...u16le(1), ...u16le(32), ...u32le(pngBytes.length), ...u32le(22),
    ...Array.from(pngBytes),
  ]);

describe('classifyIconBytes', () => {
  it('reads .ico bitmaps (Amazon, Ploid…)', () => {
    expect(classifyIconBytes(icoBitmap(16, () => 255))).toBe('full');
    expect(classifyIconBytes(icoBitmap(16, x => (x > 5 && x < 10 ? 255 : 0)))).toBe('padded');
  });

  it('reads .ico files that wrap a PNG', () => {
    expect(classifyIconBytes(icoPng(png(16, 6, () => [1, 2, 3, 255])))).toBe('full');
    expect(classifyIconBytes(icoPng(png(16, 6, x => [1, 2, 3, x > 5 && x < 10 ? 255 : 0])))).toBe('padded');
  });

  it('fills the tile for a fully opaque RGBA icon', () => {
    expect(classifyIconBytes(png(16, 6, () => [255, 100, 0, 255]))).toBe('full');
  });

  it('fills the tile for a solid icon that has its own rounded corners', () => {
    const rounded = (x: number, y: number) => {
      const corner = (x < 2 || x > 13) && (y < 2 || y > 13);
      return [255, 100, 0, corner ? 0 : 255];
    };
    expect(classifyIconBytes(png(16, 6, rounded))).toBe('full');
  });

  it('pads a logo with a see-through edge', () => {
    const circle = (x: number, y: number) => [0, 0, 0, (x - 7.5) ** 2 + (y - 7.5) ** 2 < 36 ? 255 : 0];
    expect(classifyIconBytes(png(16, 6, circle))).toBe('padded');
  });

  it('pads a logo on a transparent background', () => {
    const logo = (x: number, _y: number) => [0, 0, 0, x > 5 && x < 10 ? 255 : 0];
    expect(classifyIconBytes(png(16, 6, logo))).toBe('padded');
  });

  it('fills the tile for RGB PNGs and JPEGs (no transparency possible)', () => {
    expect(classifyIconBytes(png(8, 2, () => [10, 20, 30]))).toBe('full');
    expect(classifyIconBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe('full');
  });

  it('pads formats it cannot read (ico, svg, garbage)', () => {
    expect(classifyIconBytes(new Uint8Array([0, 0, 1, 0, 0, 0]))).toBe('padded');
    expect(classifyIconBytes(new Uint8Array([...'<svg></svg>'].map(ch => ch.charCodeAt(0))))).toBe('padded');
  });
});
