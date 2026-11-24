import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(__dirname, '..');
const outDir = path.resolve(clientRoot, '..', 'reference', 'screenshots', 'phase4');

interface ShotSpec {
  filename: string;
  query: string;
  width: number;
  height: number;
}

const SHOTS: ShotSpec[] = [
  { filename: 'color-picker.png', query: 'mode=classic&players=5&phase=chooseColor&viewport=desktop&panel=0', width: 1280, height: 720 },
  { filename: 'challenge-window.png', query: 'mode=classic&players=5&phase=challengeWindow&viewport=desktop&panel=0', width: 1280, height: 720 },
  { filename: 'swap-target.png', query: 'mode=nomercy&players=5&phase=chooseSwapTarget&viewport=desktop&panel=0', width: 1280, height: 720 },
  { filename: 'uno-catch-prompt.png', query: 'mode=classic&players=5&uno=1&viewport=desktop&panel=0', width: 1280, height: 720 },
  { filename: 'round-over-scoreboard.png', query: 'mode=classic&players=5&phase=roundOver&viewport=desktop&panel=0', width: 1280, height: 720 },
  { filename: 'match-over.png', query: 'mode=classic&players=5&phase=matchOver&viewport=desktop&panel=0', width: 1280, height: 720 },
  { filename: 'chat-mobile.png', query: 'mode=classic&players=4&chat=1&viewport=mobile&panel=0', width: 390, height: 844 },
  { filename: 'reaction-popup.png', query: 'mode=classic&players=5&reaction=1&viewport=desktop&panel=0', width: 1280, height: 720 },
  { filename: 'flip-dark-color-picker.png', query: 'mode=flip&side=dark&players=5&phase=chooseColor&viewport=desktop&panel=0', width: 1280, height: 720 },
  { filename: 'nomercy-elimination.png', query: 'mode=nomercy&players=5&eliminated=1&viewport=desktop&panel=0', width: 1280, height: 720 },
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
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(outDir, shot.filename), fullPage: false });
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
