/**
 * ChatGPTPage.ts
 * -----------------------------------------------------------------------
 * Page Object Model (POM) for https://chatgpt.com
 *
 * Keeping every locator + interaction in one class means:
 *   - Test files only call intention-revealing methods (askQuestion,
 *     startNewChat, getLastResponse ...) — they never touch raw locators.
 *   - If ChatGPT's DOM changes, there is exactly ONE file to update.
 *
 * NOTE ON SELECTORS:
 * chatgpt.com does not publish a stable public test-automation contract
 * (no documented data-testid API), and its DOM changes periodically as
 * OpenAI ships UI updates. The selectors below use the most stable
 * hooks available at the time of writing (role-based queries + the
 * data-testid/id attributes ChatGPT currently ships), with fallbacks.
 * If the app changes, this is the only file that needs updating.
 * -----------------------------------------------------------------------
 */
import { Page, Locator, expect } from '@playwright/test';
import { logger } from '../utils/logger';

export class ChatGPTPage {
  readonly page: Page;

  // Locators are declared once and reused, rather than re-queried inline
  // scattered through methods (easier to maintain, easier to log).
  readonly promptTextarea: Locator;
  readonly sendButton: Locator;
  readonly stopGeneratingButton: Locator;
  readonly assistantMessages: Locator;
  readonly newChatLink: Locator;

  constructor(page: Page) {
    this.page = page;

    // Prompt input — ChatGPT uses a contenteditable div with id="prompt-textarea"
    this.promptTextarea = page.locator('#prompt-textarea');

    // Send button — identified by its accessible name, with a data-testid fallback
    this.sendButton = page
      .getByTestId('send-button')
      .or(page.getByRole('button', { name: /send/i }));

    // The "stop generating" button appears only while a response is streaming;
    // its disappearance is our reliable signal that generation has finished.
    this.stopGeneratingButton = page.getByTestId('stop-button');

    // Each assistant message is rendered with this author-role attribute
    this.assistantMessages = page.locator('[data-message-author-role="assistant"]');

    this.newChatLink = page.getByRole('link', { name: /new chat/i });
  }

  async goto(): Promise<void> {
    try {
      await this.page.goto('https://chatgpt.com/', { waitUntil: 'domcontentloaded' });
      logger.info('Navigated to chatgpt.com');
    } catch (err) {
      logger.error(`Failed to navigate to chatgpt.com: ${(err as Error).message}`);
      throw err;
    }
  }

  /**
   * Starts a fresh conversation so that Step 3 (validation prompt) is not
   * biased by the earlier question/answer still being in context.
   */
  async startNewChat(): Promise<void> {
    try {
      await this.newChatLink.click({ timeout: 5000 });
      await expect(this.promptTextarea).toBeVisible({ timeout: 10000 });
      logger.info('Started a new chat');
    } catch (err) {
      // Fallback: some layouts don't show the link (e.g. already on a blank
      // chat, or a narrow viewport with a collapsed sidebar) — a fresh
      // navigation achieves the same "new chat" state.
      logger.warn('New Chat link not clickable, falling back to page.goto("/")');
      await this.goto();
    }
  }

  /**
   * Types a question, submits it, waits for the full response to finish
   * streaming, and returns the extracted response text.
   */
  async askQuestion(question: string): Promise<string> {
    try {
      await expect(this.promptTextarea).toBeVisible({ timeout: 15000 });
      await this.promptTextarea.click();
      await this.promptTextarea.fill(question);

      const responseCountBefore = await this.assistantMessages.count();

      await this.sendButton.click();
      logger.info(`Submitted question: "${question}"`);

      await this.waitForResponseToComplete(responseCountBefore);

      const answer = await this.getLastAssistantMessageText();
      logger.info(`Received response (${answer.length} chars)`);
      return answer;
    } catch (err) {
      logger.error(`askQuestion failed for "${question}": ${(err as Error).message}`);
      throw err;
    }
  }

  /**
   * Waits until ChatGPT has finished generating.
   * Strategy: wait for a NEW assistant message bubble to appear, then wait
   * for the "stop generating" control to disappear (streaming finished).
   * Using both signals avoids a race where we read a partially streamed
   * response.
   */
  private async waitForResponseToComplete(previousMessageCount: number): Promise<void> {
    // 1) Wait for a new assistant message container to be added to the DOM
    await expect
      .poll(async () => this.assistantMessages.count(), {
        timeout: 30000,
        message: 'Timed out waiting for a new assistant message to appear',
      })
      .toBeGreaterThan(previousMessageCount);

    // 2) Wait for the stop-generating button to disappear, i.e. streaming done.
    //    Response generation can legitimately take a while, so this timeout
    //    is intentionally generous and configurable via env var.
    const generationTimeout = Number(process.env.CHATGPT_GENERATION_TIMEOUT_MS ?? 60000);
    await this.stopGeneratingButton
      .waitFor({ state: 'hidden', timeout: generationTimeout })
      .catch(() => {
        // Some UI variants never show a stop button for very short answers
        // (e.g. "30"). That's fine — absence of the button is also a valid
        // "not generating" state, so we don't fail the test for this.
        logger.warn('Stop-generating button was not observed; assuming short/instant response.');
      });

    // Small settle buffer for the final DOM paint after streaming ends.
    await this.page.waitForTimeout(500);
  }

  private async getLastAssistantMessageText(): Promise<string> {
    const lastMessage = this.assistantMessages.last();
    await expect(lastMessage).toBeVisible({ timeout: 10000 });
    const text = await lastMessage.innerText();
    return text.trim();
  }

  /**
   * Quick check used by global-setup to confirm a saved session is
   * still authenticated before running the full suite.
   */
  async isLoggedIn(): Promise<boolean> {
    try {
      await this.promptTextarea.waitFor({ state: 'visible', timeout: 10000 });
      return true;
    } catch {
      return false;
    }
  }
}
