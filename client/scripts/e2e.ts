import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, Page } from 'playwright';
import { createServer } from 'vite';
import { Mode, MODES } from '@uno-archive/shared';
import { UnoServer } from '../../server/src/SocketServer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(__dirname, '..');

async function actOnceIfNeeded(page: Page, isMobile: boolean): Promise<boolean> {
  // Check if scoreboard (round over / match over) is visible
  const scoreboard = page.locator('[role="dialog"][aria-label="Scoreboard"]');
  if (await scoreboard.isVisible().catch(() => false)) {
    return true;
  }

  // Color picker dialog
  const colorDialog = page.locator('[role="dialog"][aria-label="Choose a colour"]');
  if (await colorDialog.isVisible().catch(() => false)) {
    await colorDialog.locator('button').first().click().catch(() => {});
    return false;
  }

  // Challenge dialog
  const challengeDialog = page.locator('[role="dialog"][aria-label="Challenge window"]');
  if (await challengeDialog.isVisible().catch(() => false)) {
    await challengeDialog.getByRole('button', { name: 'Accept penalty' }).click().catch(() => {});
    return false;
  }

  // Swap target dialog
  const swapDialog = page.locator('[role="dialog"][aria-label="Choose a player to swap hands with"]');
  if (await swapDialog.isVisible().catch(() => false)) {
    await swapDialog.locator('button').first().click().catch(() => {});
    return false;
  }

  // Call UNO if visible
  const unoBtn = page.getByRole('button', { name: /Call UNO!/i });
  if (await unoBtn.isVisible().catch(() => false)) {
    await unoBtn.click().catch(() => {});
    return false;
  }

  // Play a legal card if it's our turn
  const yourTurn = page.getByText('Your turn');
  if (await yourTurn.isVisible().catch(() => false)) {
    const legalCard = page.locator('.hand-card-legal').first();
    if (await legalCard.isVisible().catch(() => false)) {
      await legalCard.click().catch(() => {});
      if (isMobile) {
        const playBtn = page.getByRole('button', { name: 'Play selected' });
        if (await playBtn.isVisible().catch(() => false)) {
          await playBtn.click().catch(() => {});
        }
      }
      return false;
    }

    const drawBtn = page.getByRole('button', { name: /^(Draw \(D\)|Take \d+)$/ });
    if (await drawBtn.isVisible().catch(() => false)) {
      await drawBtn.click().catch(() => {});
      return false;
    }

    const passBtn = page.getByRole('button', { name: 'Pass' });
    if (await passBtn.isVisible().catch(() => false)) {
      await passBtn.click().catch(() => {});
      return false;
    }
  }

  return false;
}

async function runModeE2E(clientUrl: string, mode: Mode, testExtras: boolean): Promise<void> {
  const browser = await chromium.launch();
  try {
    const ctx1 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 } });

    const p1 = await ctx1.newPage();
    const p2 = await ctx2.newPage();
    const p3 = await ctx3.newPage();

    // Host creates room
    await p1.goto(clientUrl, { waitUntil: 'networkidle' });
    await p1.fill('#create-name', 'Host');
    await p1.fill('#room-name', `E2E ${mode}`);
    const modeLabel = mode === 'classic' ? 'UNO Classic' : mode === 'flip' ? 'UNO Flip' : "Show 'Em No Mercy";
    await p1.getByRole('button', { name: new RegExp(modeLabel, 'i') }).click();
    await p1.getByRole('button', { name: 'Create room' }).click();
    await p1.waitForURL(/\/room\/[A-Z0-9]{5}$/);

    const code = p1.url().split('/').pop()!;
    console.log(`[E2E ${mode}] Created room ${code}`);

    // P2 & P3 join via invite link
    await p2.goto(`${clientUrl}/room/${code}`, { waitUntil: 'networkidle' });
    await p2.fill('#join-name', 'PlayerTwo');
    await p2.getByRole('button', { name: 'Join room' }).click();
    await p2.getByText('House rules').waitFor();

    await p3.goto(`${clientUrl}/room/${code}`, { waitUntil: 'networkidle' });
    await p3.fill('#join-name', 'PhonePlayer');
    await p3.getByRole('button', { name: 'Join room' }).click();
    await p3.getByText('House rules').waitFor();

    // Add 1 bot & set single round (targetScore = 0)
    await p1.locator('button', { hasText: '+' }).nth(1).click();
    await p1.locator('input[type="number"]').nth(1).fill('0');
    await p1.getByRole('button', { name: 'Start game' }).click();

    await Promise.all([
      p1.getByText('Round 1').waitFor(),
      p2.getByText('Round 1').waitFor(),
      p3.getByText('Round 1').waitFor(),
    ]);

    if (testExtras) {
      // 1. Refresh mid-game and resume on P2
      await p2.reload({ waitUntil: 'networkidle' });
      await p2.getByText('Round 1').waitFor();
      console.log(`[E2E ${mode}] Refresh + resume verified`);

      // 2. Host renames room mid-game
      await p1.getByRole('button', { name: 'Rename' }).click();
      await p1.locator('input[maxlength="24"]').fill('Renamed Hall');
      await p1.getByRole('button', { name: 'Save' }).click();
      await p2.getByText('Renamed Hall').waitFor();
      console.log(`[E2E ${mode}] Mid-game rename verified`);

      // 3. Chat sent by P1, received by P2
      await p1.getByRole('button', { name: /^Chat/ }).click();
      await p1.getByLabel('Chat message').fill('Hello from E2E');
      await p1.getByRole('button', { name: 'Send' }).click();
      await p2.getByRole('button', { name: /^Chat/ }).click();
      await p2.getByText('Hello from E2E').waitFor();
      await p1.keyboard.press('Escape');
      await p2.keyboard.press('Escape');
      console.log(`[E2E ${mode}] Chat verified`);

      // 4. P3 toggles AFK
      await p3.getByRole('button', { name: "I'm AFK" }).click();
      await p3.getByRole('button', { name: 'AFK: on' }).waitFor();
      console.log(`[E2E ${mode}] AFK toggle verified`);
    }

    // Play until Scoreboard appears
    let done = false;
    const deadline = Date.now() + 90_000;
    while (!done && Date.now() < deadline) {
      const [r1, r2, r3] = await Promise.all([
        actOnceIfNeeded(p1, false),
        actOnceIfNeeded(p2, false),
        testExtras ? Promise.resolve(false) : actOnceIfNeeded(p3, true),
      ]);
      if (r1 || r2 || r3) {
        done = true;
        break;
      }
      await p1.waitForTimeout(30);
    }

    if (!done) {
      throw new Error(`[E2E ${mode}] Timed out waiting for round scoreboard`);
    }
    console.log(`[E2E ${mode}] Round completed and scoreboard displayed!`);

    await ctx1.close();
    await ctx2.close();
    await ctx3.close();
  } finally {
    await browser.close();
  }
}

async function main() {
  const unoServer = new UnoServer({
    config: { port: 0, clientOrigins: ['*'], logLevel: 'silent' },
    timing: {
      botMinDelayMs: 40,
      botMaxDelayMs: 80,
      afkDelayMs: 60,
      roundAutoAdvanceMs: 15_000,
    },
  });
  const serverPort = await unoServer.start();
  const serverUrl = `http://127.0.0.1:${serverPort}`;

  const vite = await createServer({
    root: clientRoot,
    server: { port: 0, host: '127.0.0.1' },
    define: {
      'import.meta.env.VITE_SERVER_URL': JSON.stringify(serverUrl),
    },
    logLevel: 'error',
  });
  await vite.listen();
  const addr = vite.httpServer?.address();
  const clientPort = typeof addr === 'object' && addr ? addr.port : 5173;
  const clientUrl = `http://127.0.0.1:${clientPort}`;

  try {
    for (let i = 0; i < MODES.length; i++) {
      await runModeE2E(clientUrl, MODES[i]!, i === 0);
    }
    console.log('All Phase 4 E2E tests passed!');
  } finally {
    await vite.close();
    await unoServer.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
