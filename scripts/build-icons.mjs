// Generates every raster icon from the SVGs in assets/brand/:
// web (favicon, PWA, apple-touch, maskable), Android (launcher icons, splash) and the Windows .ico for the shortcut.
// Run with: npm run icons
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const brand = (name) => readFileSync(join(root, 'assets/brand', name));
const res = join(root, 'android/app/src/main/res');
const FRAME = '#0E0E12';

const MASTER = brand('icon-master-1024.svg');
const TILE = brand('icon-windows-taskbar.svg');
const MICRO = brand('icon-micro-16.svg');
const FG = brand('ic_launcher_foreground.svg');
const MONO = brand('ic_launcher_monochrome.svg');

/** Rasterises at twice the target size (from the SVG's own viewBox width), then downsamples for clean edges. */
function render(svg, size) {
  const vb = Number(/viewBox="[\d.]+ [\d.]+ ([\d.]+)/.exec(svg.toString())?.[1] ?? 1024);
  return sharp(svg, { density: Math.min(2400, Math.max(72, (72 * size * 2) / vb)) }).resize(size, size).png().toBuffer();
}
const circle = (size) => Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></svg>`);

/** A PNG-compressed .ico: small frames from the hand-drawn 16px glyph, larger ones from the padded tile. */
async function ico(sizes) {
  const frames = await Promise.all(sizes.map((s) => render(s <= 24 ? MICRO : TILE, s)));
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  sizes.forEach((s, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(s >= 256 ? 0 : s, e);
    header.writeUInt8(s >= 256 ? 0 : s, e + 1);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(frames[i].length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += frames[i].length;
  });
  return Buffer.concat([header, ...frames]);
}

// ---- web
copyFileSync(join(root, 'assets/brand/icon-master-1024.svg'), join(root, 'public/logo.svg'));
writeFileSync(join(root, 'public/favicon.ico'), await ico([16, 24, 32, 48]));
for (const s of [64, 192, 512]) writeFileSync(join(root, `public/pwa-${s}x${s}.png`), await render(TILE, s));
writeFileSync(join(root, 'public/maskable-icon-512x512.png'), await render(MASTER, 512));
writeFileSync(join(root, 'public/apple-touch-icon-180x180.png'), await sharp(await render(MASTER, 180)).flatten({ background: '#C6CDFF' }).png().toBuffer());
writeFileSync(join(root, 'assets/icon-only.png'), await render(MASTER, 512));
writeFileSync(join(root, 'assets/icon-foreground.png'), await render(FG, 512));

// ---- Windows shortcut icon
mkdirSync(join(root, 'launcher'), { recursive: true });
writeFileSync(join(root, 'launcher/storyteller.ico'), await ico([16, 24, 32, 48, 64, 128, 256]));

// ---- Android launcher icons
const DENSITY = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(DENSITY)) {
  const dir = join(res, `mipmap-${d}`);
  const legacy = Math.round(48 * k);
  const adaptive = Math.round(108 * k);
  writeFileSync(join(dir, 'ic_launcher.png'), await render(TILE, legacy));
  writeFileSync(join(dir, 'ic_launcher_round.png'), await sharp(await render(MASTER, legacy)).composite([{ input: circle(legacy), blend: 'dest-in' }]).png().toBuffer());
  writeFileSync(join(dir, 'ic_launcher_foreground.png'), await render(FG, adaptive));
  writeFileSync(join(dir, 'ic_launcher_monochrome.png'), await render(MONO, adaptive));
}

// ---- Android splash: the icon tile centred on the app's black frame, at every existing splash size
for (const dir of readdirSync(res).filter((d) => d.startsWith('drawable'))) {
  const file = join(res, dir, 'splash.png');
  let meta;
  try {
    meta = await sharp(file).metadata();
  } catch {
    continue;
  }
  const icon = Math.round(Math.min(meta.width, meta.height) * 0.28);
  const tile = await render(TILE, icon);
  const out = await sharp({ create: { width: meta.width, height: meta.height, channels: 4, background: FRAME } })
    .composite([{ input: tile, left: Math.round((meta.width - icon) / 2), top: Math.round((meta.height - icon) / 2) }])
    .png()
    .toBuffer();
  writeFileSync(file, out);
}

console.log('Icons written: public/, assets/, launcher/storyteller.ico, android mipmaps and splash screens.');
