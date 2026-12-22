// Draws the app icons. Needs Playwright with Chromium; the PNGs are committed,
// so this only runs when the design changes.
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

// Original mark: a route line with stops, ending at the stop you boarded.
// Kept inside the middle 80% so it survives a maskable crop.
const svg = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#28265c"/>
  <path d="M146 384 V280 Q146 232 194 232 H318 Q366 232 366 184 V150"
        fill="none" stroke="#a9b9dc" stroke-width="40" stroke-linecap="round"/>
  <circle cx="146" cy="384" r="36" fill="#3d5c93" stroke="#fff" stroke-width="18"/>
  <circle cx="256" cy="232" r="30" fill="#3d5c93" stroke="#fff" stroke-width="16"/>
  <circle cx="366" cy="140" r="62" fill="#fff"/>
  <path d="M338 141 l20 20 36 -40" fill="none" stroke="#28265c" stroke-width="18"
        stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const icons = [
  ['public/icons/apple-touch-icon.png', 180],
  ['public/icons/icon-192.png', 192],
  ['public/icons/icon-512.png', 512],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [path, size] of icons) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0">${svg(size)}</body>`);
  await page.screenshot({ path });
}
await browser.close();
