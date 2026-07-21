/**
 * chatgpt.spec.ts
 * -----------------------------------------------------------------------
 * Data-driven suite: one Playwright test is generated per row of
 * data/TestData.xlsx. Each test:
 *
 *   Step 2 - Asks the Question column to ChatGPT and captures the answer.
 *   Step 3 - Opens a NEW chat and asks ChatGPT to judge whether that
 *            answer is semantically equivalent to the Expected Answer.
 *   Step 4 - Writes Actual Answer + PASS/FAIL back into the Excel file,
 *            and asserts PASS so the Playwright/HTML report's own
 *            Total/Passed/Failed counters reflect real test outcomes.
 *
 * The Excel file is read ONCE at module scope (synchronously) so that
 * `test()` can be called once per row here, at file-load time.
 * -----------------------------------------------------------------------
 */
import { test, expect } from '@playwright/test';
import * as path from 'path';
import { ChatGPTPage } from '../pages/ChatGPTPage';
import { ExcelUtil, TestCase } from '../utils/excelUtil';
import { buildValidationPrompt, parseValidationVerdict } from '../utils/responseValidator';
import { logger } from '../utils/logger';

const TEST_DATA_PATH = path.join(__dirname, '..', 'data', 'TestData.xlsx');

// Synchronous load -> lets us generate one `test()` per row below.
const excelUtil = ExcelUtil.load(TEST_DATA_PATH);
const testCases: TestCase[] = excelUtil.getAllTestCases();

if (testCases.length === 0) {
  throw new Error(
    `No test cases found in ${TEST_DATA_PATH}. Check the file has a header row ` +
      `plus data rows, and that column A (Test ID) is populated.`
  );
}

test.describe.serial('ChatGPT data-driven validation', () => {
  for (const testCase of testCases) {
    test(`${testCase.testId} - ${testCase.question}`, async ({ page }, testInfo) => {
      const chatPage = new ChatGPTPage(page);
      logger.info(`===== Starting ${testCase.testId} =====`);

      try {
        // ---------------------------------------------------------
        // Step 2 - Ask the question, capture ChatGPT's answer
        // ---------------------------------------------------------
        let actualAnswer = '';
        await test.step('Ask question to ChatGPT', async () => {
          await chatPage.goto();
          actualAnswer = await chatPage.askQuestion(testCase.question);
          excelUtil.updateActualAnswer(testCase.rowNumber, actualAnswer);
        });

        // ---------------------------------------------------------
        // Step 3 - New chat, ask ChatGPT to validate the answer
        // ---------------------------------------------------------
        let verdict = { result: 'FAIL' as 'PASS' | 'FAIL', reason: 'not evaluated' };
        await test.step('Validate answer via a new ChatGPT chat', async () => {
          await chatPage.startNewChat();
          const validationPrompt = buildValidationPrompt(testCase.expectedAnswer, actualAnswer);
          const validationResponse = await chatPage.askQuestion(validationPrompt);
          verdict = parseValidationVerdict(validationResponse);

          logger.info(
            `${testCase.testId} verdict: ${verdict.result} — reason: ${verdict.reason}`
          );
          // Attach the raw evaluation text to the HTML report for human review,
          // regardless of pass/fail — makes every result auditable, not a black box.
          await testInfo.attach('chatgpt-validation-response', {
            body: validationResponse,
            contentType: 'text/plain',
          });
        });

        // ---------------------------------------------------------
        // Step 4 - Persist the result to Excel
        // ---------------------------------------------------------
        excelUtil.updateVerdict(testCase.rowNumber, verdict.result);

        expect(
          verdict.result,
          `Expected/Actual mismatch per ChatGPT's evaluation: ${verdict.reason}`
        ).toBe('PASS');
      } catch (err) {
        // Explicit failure handling: log, screenshot, persist a FAIL result,
        // then rethrow so Playwright still marks the test (and HTML report)
        // as failed and attaches its own trace/video per playwright.config.ts.
        const error = err as Error;
        logger.error(`${testCase.testId} failed: ${error.message}`);

        const screenshotPath = path.join(
          __dirname,
          '..',
          'screenshots',
          `${testCase.testId}-failure.png`
        );
        try {
          await page.screenshot({ path: screenshotPath, fullPage: true });
          await testInfo.attach('failure-screenshot', { path: screenshotPath });
          logger.info(`Screenshot saved: ${screenshotPath}`);
        } catch (screenshotErr) {
          logger.error(`Could not capture screenshot: ${(screenshotErr as Error).message}`);
        }

        // Best-effort: still record a FAIL in Excel even on an unexpected
        // exception (e.g. navigation timeout), so the sheet never shows a
        // stale/blank Result for a row that was actually attempted.
        try {
          excelUtil.updateVerdict(testCase.rowNumber, 'FAIL');
        } catch {
          /* if Excel itself is unreachable, we've already logged the root cause above */
        }

        throw error;
      }
    });
  }
});
