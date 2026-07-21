import { defineConfig, devices } from '@playwright/test';
import * as path from 'path';

const STORAGE_STATE_PATH = path.join(__dirname, 'auth', 'storageState.json');

export default defineConfig({
  testDir: './tests',
  timeout: 120_000, // ChatGPT generation can take a while, longer than a typical UI action
  expect: { timeout: 15_000 },
  fullyParallel: false,

  // IMPORTANT: kept at 1 worker on purpose.
  // Test cases share a single Excel workbook (read once, written per row)
  // and a single ChatGPT session — running workers > 1 would cause
  // concurrent writes to TestData.xlsx and overlapping chat sessions.
  workers: 1,
  retries: 1,

  reporter: [
    ['list'],
    ['html', { outputFolder: 'reports/html-report', open: 'never' }],
  ],

  use: {
    baseURL: 'https://chatgpt.com',
    storageState: STORAGE_STATE_PATH,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  outputDir: 'test-results',
});
