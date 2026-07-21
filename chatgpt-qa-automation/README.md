# ChatGPT Data-Driven UI Automation

A Playwright + TypeScript framework that reads test cases from `TestData.xlsx`,
asks each question to ChatGPT, has ChatGPT itself judge whether the answer
matches expectations, and writes the result back into the spreadsheet.

## Folder structure

```
chatgpt-qa-automation/
├── pages/
│   └── ChatGPTPage.ts        # Page Object Model — all locators & UI actions
├── utils/
│   ├── excelUtil.ts           # Excel read/write (SheetJS, synchronous)
│   ├── logger.ts               # Winston logger (console + file)
│   └── responseValidator.ts   # Builds validation prompt, parses PASS/FAIL
├── tests/
│   └── chatgpt.spec.ts        # Data-driven spec — one test per Excel row
├── data/
│   └── TestData.xlsx          # Test data (Test ID, Question, Expected/Actual, Result)
├── auth/
│   └── storageState.json      # Saved login session (generated, gitignored)
├── global-setup.ts             # One-time manual login helper
├── playwright.config.ts
├── package.json
└── reports/html-report/        # Generated HTML report (after a run)
```

## Design decisions

**Page Object Model (POM).** `ChatGPTPage.ts` is the only file that knows
about ChatGPT's DOM. Tests call intention-revealing methods
(`askQuestion`, `startNewChat`) — if the UI changes, one file needs updating.

**Synchronous Excel I/O (SheetJS).** Playwright needs the list of test
cases at *module-load time* to register one real `test()` per Excel row —
this is what makes the HTML report's Total/Passed/Failed counts map to
actual test cases instead of one monolithic test. SheetJS's `readFile`/
`writeFile` are synchronous, which makes that possible without top-level
`await` gymnastics.

**Single worker (`workers: 1`).** All tests read/write the same
`TestData.xlsx` file and reuse the same ChatGPT session. Running workers
in parallel would race on both. Test cases run sequentially by design
(`test.describe.serial`).

**Manual login, saved session — not scripted credentials.**
chatgpt.com sits behind bot-detection (Cloudflare, occasional CAPTCHA/device
verification) that makes scripting the login form unreliable and risks
flagging the account. Instead, `global-setup.ts` opens a real browser once,
a human logs in normally, and the authenticated session is saved via
Playwright's `storageState`. Every subsequent run reuses that session — no
password is ever typed by the automation. **This is the single most
important constraint of this assignment**: re-run `npm run login:setup`
whenever the session expires (you'll see every test fail at the same
"open ChatGPT" step as the signal).

**Validation prompt design (Step 3).** See `utils/responseValidator.ts` for
the full rationale. In short: the prompt asks ChatGPT to judge *semantic*
equivalence (not exact string match), and forces a strict
`Verdict: PASS`/`Verdict: FAIL` line so parsing is deterministic instead of
fuzzy-matching prose. The full evaluation text (including ChatGPT's
one-sentence reason) is attached to the HTML report for every test case —
pass or fail — so results are human-auditable, not a black box.

**Exception handling + screenshots.** Every test wraps its steps in
try/catch. On any failure: the error is logged, a full-page screenshot is
saved to `screenshots/<TestID>-failure.png` and attached to the HTML
report, a best-effort `FAIL` is written to Excel (so the sheet is never
left with a stale blank result), and the error is rethrown so Playwright's
own reporter, trace, and video capture (configured in
`playwright.config.ts`) also kick in.

## Prerequisites

- Node.js 18+
- A ChatGPT account (chatgpt.com), logged in manually once (see below)

## Setup

```bash
npm install
npx playwright install chromium

# One-time: log in manually and save the session
npm run login:setup
# A browser window opens -> log in to ChatGPT normally ->
# once you see the chat screen, go back to the terminal and press ENTER.
```

## Running the suite

```bash
npm test                 # headless run, all test cases from TestData.xlsx
npm run test:headed      # see the browser while it runs
npm run test:debug       # Playwright Inspector, step through
npm run report           # open the generated HTML report
```

After a run:
- `data/TestData.xlsx` is updated in place with **Actual Answer** and **Result**.
- `reports/html-report/` contains the full HTML report (steps, screenshots,
  traces, video on failure, and the attached raw ChatGPT validation text
  for every case).
- `logs/run-<timestamp>.log` contains the full execution log for that run.
- `screenshots/` contains a PNG for every failed test case.

## Extending the test data

Add more rows to `data/TestData.xlsx` (same 5 columns, same header row) —
no code changes needed. The suite reads the sheet at run time and
generates one test per row automatically.

## Known constraints / things worth flagging to a reviewer

- **Selector stability**: chatgpt.com has no published, versioned
  test-automation contract. Selectors in `ChatGPTPage.ts` use the most
  stable hooks available (role-based queries + current `data-testid`/`id`
  attributes) but may need updating if OpenAI ships a UI change — that's
  precisely why they're isolated to one file.
- **Non-determinism**: ChatGPT's answers (and its own PASS/FAIL judgments)
  are not 100% deterministic between runs. The validation prompt is
  designed to minimize this (strict output format, explicit semantic-vs-
  literal instruction), but a small amount of flakiness on borderline
  cases is inherent to using an LLM as the oracle, not a defect in the
  framework itself.
- **Terms of Service**: automating a personal ChatGPT account via browser
  UI scripting is a gray area relative to OpenAI's ToS. This was built to
  satisfy the assignment's explicit requirement to automate chatgpt.com;
  for production use, OpenAI's official API would be the compliant and
  far more stable choice for both asking questions and validating answers.
