import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(__dirname, '..');
const outDir = path.resolve(clientRoot, '..', 'reference', 'screenshots', 'phase3');

interface ShotSpec {
  filename: string;
  query: string;
  width: number;
  height: number;
}

const SHOTS: ShotSpec[] = [
  { filename: 'classic-desktop.png', query: 'mode=classic&players=5&viewport=desktop&panel=0', width: 1280, height: 720 },
  { filename: 'classic-mobile.png', query: 'mode=classic&players=4&viewport=mobile&panel=0', width: 390, height: 844 },
  { filename: 'flip-light-desktop.png', query: 'mode=flip&side=light&players=5&viewport=desktop&panel=0', width: 1280, height: 720 },
  { filename: 'flip-dark-desktop.png', query: 'mode=flip&side=dark&players=5&viewport=desktop&panel=0', width: 1280, height: 720 },
  { filename: 'flip-dark-mobile.png', query: 'mode=flip&side=dark&players=4&viewport=mobile&panel=0', width: 390, height: 844 },
  { filename: 'nomercy-desktop.png', query: 'mode=nomercy&players=5&viewport=desktop&panel=0', width: 1280, height: 720 },
  { filename: 'nomercy-mobile.png', query: 'mode=nomercy&players=4&viewport=mobile&panel=0', width: 390, height: 844 },
  { filename: 'classic-10-players-desktop.png', query: 'mode=classic&players=10&uno=1&viewport=desktop&panel=0', width: 1280, height: 720 },
  { filename: 'nomercy-stack-desktop.png', query: 'mode=nomercy&players=6&stack=1&reverse=1&viewport=desktop&panel=0', width: 1280, height: 720 },
];

async function main() {
  fs.mkdirSync(outDir, { recursive: true });

  const vite = await createServer({
    root: clientRoot,
    server: { port: 0, host: '127.0.0.1' },
    logLevel: 'error',
  });
  await vite.listen();
  const address = vite.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 5173;
  const baseUrl = `http://127.0.0.1:${port}`;

  const browser = await chromium.launch();
  try {
    for (const shot of SHOTS) {
      const page = await browser.newPage({ viewport: { width: shot.width, height: shot.height } });
      await page.goto(`${baseUrl}/dev/table?${shot.query}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(300);
      const dest = path.join(outDir, shot.filename);
      await page.screenshot({ path: dest, fullPage: false });
      console.log(`Saved ${shot.filename}`);
      await page.close();
    }
  } finally {
    await browser.close();
    await vite.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
