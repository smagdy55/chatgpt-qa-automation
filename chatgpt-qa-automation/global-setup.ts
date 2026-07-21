/**
 * global-setup.ts
 * -----------------------------------------------------------------------
 * Run this ONCE manually (npm run login:setup) before executing the suite.
 *
 * WHY MANUAL LOGIN INSTEAD OF AUTOMATING THE LOGIN FORM:
 *   chatgpt.com sits behind Cloudflare bot-detection and frequently
 *   requires CAPTCHA / device verification on login, especially from
 *   headless or newly-seen browser fingerprints. Scripting username/
 *   password entry against it is unreliable and can lock the account.
 *
 *   Instead, we open a real (headed) browser once, let a human log in
 *   normally, and persist the authenticated session (cookies + storage)
 *   to disk via Playwright's `storageState`. Every test run afterwards
 *   reuses that saved session — no credentials are ever hard-coded or
 *   typed by the automation itself.
 *
 * Re-run this script whenever the saved session expires (you'll see
 * login-page failures in the suite as the signal to do so).
 * -----------------------------------------------------------------------
 */
import { chromium } from '@playwright/test';
import * as path from 'path';
import * as fs from 'fs';

const AUTH_DIR = path.join(__dirname, 'auth');
const STORAGE_STATE_PATH = path.join(AUTH_DIR, 'storageState.json');

async function main() {
  if (!fs.existsSync(AUTH_DIR)) fs.mkdirSync(AUTH_DIR, { recursive: true });

  console.log('Opening a browser window — please log in to ChatGPT manually.');
  console.log('Once you land on the main chat screen, come back to this terminal and press ENTER.');

  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('https://chatgpt.com/');

  // Block until the user presses Enter in the terminal, giving them
  // however long they need to complete login / any verification step.
  await waitForEnterKey();

  await context.storageState({ path: STORAGE_STATE_PATH });
  console.log(`Session saved to ${STORAGE_STATE_PATH}`);

  await browser.close();
}

function waitForEnterKey(): Promise<void> {
  return new Promise((resolve) => {
    process.stdin.resume();
    process.stdin.once('data', () => {
      process.stdin.pause();
      resolve();
    });
  });
}

main().catch((err) => {
  console.error('Login setup failed:', err);
  process.exit(1);
});
