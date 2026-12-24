/* eslint-disable no-bitwise -- binary image parsing */
import {unzlibSync} from 'fflate';

/**
 * "full": the icon is a solid square, so it fills the whole tile (no frame around it).
 * "padded": it has see-through parts (rounded corners, a logo on a transparent background,
 * or a format we can't read), so it sits on a white tile with some padding, which keeps
 * black logos visible in dark mode.
 */
export type IconShape = 'full' | 'padded';

/** Bump when the detection rule changes so saved results are checked again. */
const SHAPE_VERSION = 'v3';
/** Key for an icon's saved shape in the store's iconShapes. */
export const iconShapeKey = (uri: string) => `${SHAPE_VERSION}|${uri}`;

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CHANNELS: Record<number, number> = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4};
const OPAQUE = 250;

const readU32 = (b: Uint8Array, i: number) =>
  ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const ascii = (b: Uint8Array, i: number, n: number) =>
  String.fromCharCode(...Array.from(b.subarray(i, i + n)));

const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

const classifyPng = (bytes: Uint8Array): IconShape => {
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let transparency: Uint8Array | null = null;
  const idat: Uint8Array[] = [];

  while (offset + 8 <= bytes.length) {
    const length = readU32(bytes, offset);
    const type = ascii(bytes, offset + 4, 4);
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = readU32(data, 0);
      height = readU32(data, 4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'tRNS') {
      transparency = data;
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }

  // Grey or RGB without a transparency chunk can't have see-through pixels.
  if ((colorType === 0 || colorType === 2 || colorType === 3) && !transparency) {
    return 'full';
  }
  if (!width || !height || interlace !== 0 || bitDepth !== 8 || !CHANNELS[colorType]) {
    return 'padded';
  }

  const total = idat.reduce((sum, part) => sum + part.length, 0);
  const compressed = new Uint8Array(total);
  let at = 0;
  for (const part of idat) {
    compressed.set(part, at);
    at += part.length;
  }

  const bpp = CHANNELS[colorType];
  const stride = width * bpp;
  const raw = unzlibSync(compressed);
  const pixels = new Uint8Array(stride * height);

  // Undo PNG's per-row filters.
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    const up = row - stride;
    for (let x = 0; x < stride; x++) {
      const value = raw[src + x];
      const a = x >= bpp ? pixels[row + x - bpp] : 0;
      const b = y > 0 ? pixels[up + x] : 0;
      const c = x >= bpp && y > 0 ? pixels[up + x - bpp] : 0;
      let out = value;
      if (filter === 1) {
        out = value + a;
      } else if (filter === 2) {
        out = value + b;
      } else if (filter === 3) {
        out = value + ((a + b) >> 1);
      } else if (filter === 4) {
        out = value + paeth(a, b, c);
      }
      pixels[row + x] = out & 255;
    }
  }

  const alphaAt = (x: number, y: number): number => {
    const i = y * stride + x * bpp;
    if (colorType === 6) {
      return pixels[i + 3];
    }
    if (colorType === 4) {
      return pixels[i + 1];
    }
    if (colorType === 3) {
      return transparency && pixels[i] < transparency.length ? transparency[pixels[i]] : 255;
    }
    return 255; // grey/RGB with a tRNS colour key: treat as opaque
  };

  return shapeFromAlpha(width, height, alphaAt);
};

/**
 * A solid icon is opaque along its edges. Corners are skipped on purpose: many solid icons
 * have their own slightly rounded (see-through) corners, which the tile's own rounding
 * hides. A logo on a transparent background is see-through at the edges.
 */
const shapeFromAlpha = (
  width: number,
  height: number,
  alphaAt: (x: number, y: number) => number,
): IconShape => {
  const insetX = Math.max(1, Math.round(width * 0.03));
  const insetY = Math.max(1, Math.round(height * 0.03));
  const probes: Array<[number, number]> = [];
  for (const f of [0.3, 0.5, 0.7]) {
    const px = Math.round((width - 1) * f);
    const py = Math.round((height - 1) * f);
    probes.push([px, insetY], [px, height - 1 - insetY], [insetX, py], [width - 1 - insetX, py]);
  }
  return probes.every(([x, y]) => alphaAt(x, y) >= OPAQUE) ? 'full' : 'padded';
};

const readU32LE = (b: Uint8Array, i: number) =>
  (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const readU16LE = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);

/** .ico files (e.g. amazon.com, ploid.com): look at the biggest image inside. */
const classifyIco = (bytes: Uint8Array): IconShape => {
  const count = readU16LE(bytes, 4);
  let best = -1;
  let bestArea = -1;
  for (let i = 0; i < count; i++) {
    const entry = 6 + i * 16;
    const w = bytes[entry] || 256;
    const h = bytes[entry + 1] || 256;
    if (w * h > bestArea) {
      bestArea = w * h;
      best = entry;
    }
  }
  if (best < 0) {
    return 'padded';
  }

  const size = readU32LE(bytes, best + 8);
  const start = readU32LE(bytes, best + 12);
  const image = bytes.subarray(start, start + size);
  if (PNG_SIGNATURE.every((value, i) => image[i] === value)) {
    return classifyPng(image);
  }

  // Classic bitmap: a BITMAPINFOHEADER, then bottom-up pixel rows, then a 1-bit AND mask.
  const headerSize = readU32LE(image, 0);
  const width = readU32LE(image, 4);
  const height = readU32LE(image, 8) / 2;
  const bitCount = readU16LE(image, 14);
  if (!width || !height) {
    return 'padded';
  }
  const colors = bitCount <= 8 ? (readU32LE(image, 32) || 1 << bitCount) * 4 : 0;
  const pixelStart = headerSize + colors;
  const rowBytes = Math.ceil((width * bitCount) / 32) * 4;
  const maskStart = pixelStart + rowBytes * height;
  const maskRow = Math.ceil(width / 32) * 4;

  const alphaAt = (x: number, y: number): number => {
    const row = height - 1 - y; // rows are stored bottom-up
    if (bitCount === 32) {
      return image[pixelStart + row * rowBytes + x * 4 + 3];
    }
    const maskByte = image[maskStart + row * maskRow + (x >> 3)];
    return maskByte & (0x80 >> (x & 7)) ? 0 : 255;
  };

  // Some 32-bit icons leave the alpha channel empty and rely on the mask instead.
  if (bitCount === 32) {
    let anyAlpha = false;
    for (let i = pixelStart + 3; i < maskStart; i += 4) {
      if (image[i]) {
        anyAlpha = true;
        break;
      }
    }
    if (!anyAlpha) {
      return shapeFromAlpha(width, height, (x, y) => {
        const row = height - 1 - y;
        const maskByte = image[maskStart + row * maskRow + (x >> 3)];
        return maskByte & (0x80 >> (x & 7)) ? 0 : 255;
      });
    }
  }
  return shapeFromAlpha(width, height, alphaAt);
};

/** Decides how an icon should sit in its tile from the image file's bytes. */
export const classifyIconBytes = (bytes: Uint8Array): IconShape => {
  try {
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      return 'full'; // JPEG has no transparency
    }
    if (PNG_SIGNATURE.every((value, i) => bytes[i] === value)) {
      return classifyPng(bytes);
    }
    if (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0 && readU16LE(bytes, 4) > 0) {
      return classifyIco(bytes);
    }
    if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
      const chunk = ascii(bytes, 12, 4);
      if (chunk === 'VP8 ') {
        return 'full'; // lossy WebP without an alpha channel
      }
      if (chunk === 'VP8X') {
        return bytes[20] & 0x10 ? 'padded' : 'full';
      }
    }
  } catch {
    // Fall through to the safe choice.
  }
  return 'padded';
};
