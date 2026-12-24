// Generates every WebNest app icon ("App window" concept) from one SVG design.
// Usage (needs sharp): npx -p sharp@0.34.4 node scripts/generate_app_icons.mjs .
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
const out = (...p) => path.join(root, ...p);
const write = async (svg, size, file, {flatten} = {}) => {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  let img = sharp(Buffer.from(svg), {density: 300}).resize(size, size);
  if (flatten) img = img.flatten({background: '#000000'});
  await img.png({compressionLevel: 9}).toFile(file);
};

// ---- Design (1024 art box) -------------------------------------------------
const lin = (id, a, b) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const rad = (id, c, o) =>
  `<radialGradient id="${id}"><stop offset="0" stop-color="${c}" stop-opacity="${o}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;

const THEMES = {
  light: {bg: ['#8D6BFF', '#4F2EE6'], glowA: ['#3FE0C5', 0.55], glowB: ['#FF7A59', 0.6]},
  dark: {bg: ['#241B44', '#0C0A16'], glowA: ['#7C5CFF', 0.6], glowB: ['#FF7A59', 0.32]},
};

/** Background layer drawn on a canvas of `c` px whose central 1024 box holds the art. */
const background = (theme, c = 1024) => {
  const t = THEMES[theme];
  const k = c / 1024;
  const off = (c - 1024) / 2;
  return `<defs>${lin('bg', ...t.bg)}${rad('ga', ...t.glowA)}${rad('gb', ...t.glowB)}</defs>
  <rect width="${c}" height="${c}" fill="url(#bg)"/>
  <circle cx="${off + 170}" cy="${off + 150}" r="${520 * k}" fill="url(#ga)"/>
  <circle cx="${off + 930}" cy="${off + 960}" r="${560 * k}" fill="url(#gb)"/>`;
};

const TILE_COLORS = ['#7C5CFF', '#FF6B4A', '#22C3A6', '#FFC24B'];
const TILES = [
  [312, 410],
  [532, 410],
  [312, 580],
  [532, 580],
];

/** The browser window with four app tiles. mode: light | dark | tinted | mono. */
const ART_SCALE = 1.12;
const windowArt = mode =>
  `<g transform="translate(512 512) scale(${ART_SCALE}) translate(-512 -512)">${windowArtRaw(mode)}</g>`;
const windowArtRaw = mode => {
  if (mode === 'mono') {
    // Single-colour silhouette for Android themed icons (only alpha is used).
    return `<g fill="#fff">
      <rect x="240" y="270" width="544" height="484" rx="104" fill="none" stroke="#fff" stroke-width="40"/>
      ${[320, 384, 448].map(x => `<circle cx="${x}" cy="345" r="22"/>`).join('')}
      ${TILES.map(([x, y]) => `<rect x="${x}" y="${y}" width="180" height="140" rx="44"/>`).join('')}
    </g>`;
  }
  const tinted = mode === 'tinted';
  const dark = mode === 'dark';
  const windowFill = tinted ? '#FFFFFF' : dark ? '#1D1830' : '#FFFFFF';
  const tiles = tinted ? ['#3C3C3C', '#5A5A5A', '#787878', '#969696'] : TILE_COLORS;
  const dots = tinted ? ['#9A9A9A', '#9A9A9A', '#9A9A9A'] : ['#FF6B4A', '#FFC24B', '#22C3A6'];
  return `<defs><filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="28" stdDeviation="34" flood-color="#1A0B5C" flood-opacity="${tinted ? 0 : dark ? 0.6 : 0.35}"/></filter></defs>
  <rect x="222" y="252" width="580" height="520" rx="118" fill="${windowFill}" filter="url(#sh)" ${dark ? 'stroke="#3A3060" stroke-width="8"' : ''}/>
  ${[320, 384, 448].map((x, i) => `<circle cx="${x}" cy="340" r="22" fill="${dots[i]}"/>`).join('')}
  ${TILES.map(([x, y], i) => `<rect x="${x}" y="${y}" width="180" height="140" rx="44" fill="${tiles[i]}"/>`).join('')}`;
};

const svg = (c, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${c}" height="${c}" viewBox="0 0 ${c} ${c}">${body}</svg>`;
/** Art centred on a bigger canvas (Android adaptive layers are 108dp with a 72dp visible core). */
const placed = (c, inner) => `<g transform="translate(${(c - 1024) / 2} ${(c - 1024) / 2})">${inner}</g>`;

const full = theme => svg(1024, background(theme) + windowArt(theme));
const tintedFull = svg(1024, `<rect width="1024" height="1024" fill="#000"/>` + windowArt('tinted'));

// ---- iOS ---------------------------------------------------------------------
const iosDir = out('ios/WebNestApp/Images.xcassets/AppIcon.appiconset');
for (const f of fs.readdirSync(iosDir)) {
  if (f.endsWith('.png')) fs.unlinkSync(path.join(iosDir, f));
}
await write(full('light'), 1024, path.join(iosDir, 'AppIcon-1024.png'), {flatten: true});
await write(full('dark'), 1024, path.join(iosDir, 'AppIcon-1024-dark.png'), {flatten: true});
await write(tintedFull, 1024, path.join(iosDir, 'AppIcon-1024-tinted.png'), {flatten: true});
const entry = (filename, appearance) => ({
  ...(appearance ? {appearances: [{appearance: 'luminosity', value: appearance}]} : {}),
  filename,
  idiom: 'universal',
  platform: 'ios',
  size: '1024x1024',
});
fs.writeFileSync(
  path.join(iosDir, 'Contents.json'),
  JSON.stringify(
    {
      images: [
        entry('AppIcon-1024.png'),
        entry('AppIcon-1024-dark.png', 'dark'),
        entry('AppIcon-1024-tinted.png', 'tinted'),
      ],
      info: {author: 'xcode', version: 1},
    },
    null,
    2,
  ) + '\n',
);

// ---- Android -------------------------------------------------------------------
const res = out('android/app/src/main/res');
const DENSITIES = {mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4};
const C = 1536; // 108dp canvas when the 1024 art fills the 72dp visible core.
const bgLayer = theme => svg(C, background(theme, C));
const fgLayer = svg(C, placed(C, windowArt('light')));
const fgLayerDark = svg(C, placed(C, windowArt('dark')));
const monoLayer = svg(C, placed(C, windowArt('mono')));

const legacy = (theme, shape) => {
  const clip =
    shape === 'round'
      ? '<clipPath id="m"><circle cx="512" cy="512" r="512"/></clipPath>'
      : '<clipPath id="m"><rect width="1024" height="1024" rx="230"/></clipPath>';
  // Legacy icons show the full art slightly inset, like the adaptive version.
  return svg(
    1024,
    `<defs>${clip}</defs><g clip-path="url(#m)">${background(theme)}<g transform="translate(51 51) scale(0.9)">${windowArt(theme)}</g></g>`,
  );
};

for (const [dpi, k] of Object.entries(DENSITIES)) {
  const layer = Math.round(108 * k);
  const icon = Math.round(48 * k);
  for (const night of [false, true]) {
    const dir = path.join(res, `mipmap-${night ? 'night-' : ''}${dpi}`);
    const theme = night ? 'dark' : 'light';
    await write(bgLayer(theme), layer, path.join(dir, 'ic_launcher_background.png'));
    await write(night ? fgLayerDark : fgLayer, layer, path.join(dir, 'ic_launcher_foreground.png'));
    await write(legacy(theme, 'square'), icon, path.join(dir, 'ic_launcher.png'));
    await write(legacy(theme, 'round'), icon, path.join(dir, 'ic_launcher_round.png'));
  }
  await write(monoLayer, layer, path.join(res, `mipmap-${dpi}`, 'ic_launcher_monochrome.png'));
}

const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />
</adaptive-icon>
`;
fs.mkdirSync(path.join(res, 'mipmap-anydpi-v26'), {recursive: true});
fs.writeFileSync(path.join(res, 'mipmap-anydpi-v26', 'ic_launcher.xml'), adaptive);
fs.writeFileSync(path.join(res, 'mipmap-anydpi-v26', 'ic_launcher_round.xml'), adaptive);

// ---- Store + in-app logo + previews ----------------------------------------------
await write(full('light'), 512, out('marketing/app-icon/play-store-512.png'), {flatten: true});
await write(full('light'), 1024, out('marketing/app-icon/app-store-1024.png'), {flatten: true});
await write(full('dark'), 1024, out('marketing/app-icon/app-icon-dark-1024.png'), {flatten: true});
await write(
  svg(1024, `<defs><clipPath id="m"><rect width="1024" height="1024" rx="230"/></clipPath></defs><g clip-path="url(#m)">${background('light')}${windowArt('light')}</g>`),
  1024,
  out('src/assets/images/webnest-logo.png'),
);
fs.writeFileSync(out('marketing/app-icon/app-icon.svg'), full('light'));
fs.writeFileSync(out('marketing/app-icon/app-icon-dark.svg'), full('dark'));
console.log('done');
