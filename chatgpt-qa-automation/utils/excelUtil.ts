/**
 * excelUtil.ts
 * -----------------------------------------------------------------------
 * All Excel I/O for the framework lives here so that:
 *   - Test files never touch the xlsx library directly (single responsibility).
 *   - Column layout is defined in one place -> easy to extend the sheet.
 *
 * Expected columns (row 1 = header), in this exact order:
 *   A: Test ID | B: Question | C: Expected Answer | D: Actual Answer | E: Result
 *
 * WHY SheetJS (`xlsx`) INSTEAD OF AN ASYNC LIBRARY:
 * Playwright needs the full list of test cases available SYNCHRONOUSLY at
 * module-load time in order to register one `test()` per Excel row (this
 * is what makes the HTML report show a real "Total / Passed / Failed"
 * count per test case, rather than one big test with internal steps).
 * SheetJS's readFile/writeFile are synchronous, which makes that possible.
 *
 * CONCURRENCY NOTE:
 * The framework runs with a single Playwright worker (see
 * playwright.config.ts -> workers: 1) so that test cases execute strictly
 * sequentially and every write to TestData.xlsx is safe (no concurrent
 * writers). Do not raise `workers` above 1 without moving to a per-worker
 * output file or a real datastore.
 * -----------------------------------------------------------------------
 */
import * as XLSX from 'xlsx';
import { logger } from './logger';

export interface TestCase {
  rowNumber: number; // 1-based spreadsheet row (for writing results back)
  testId: string;
  question: string;
  expectedAnswer: string;
  actualAnswer: string;
  result: string;
}

const COLUMNS = {
  testId: 'A',
  question: 'B',
  expectedAnswer: 'C',
  actualAnswer: 'D',
  result: 'E',
} as const;

const HEADER_ROW = 1;

export class ExcelUtil {
  private workbook: XLSX.WorkBook;
  private sheetName: string;
  private readonly filePath: string;

  private constructor(filePath: string) {
    this.filePath = filePath;
    this.workbook = XLSX.readFile(filePath);
    this.sheetName = this.workbook.SheetNames[0];
    if (!this.sheetName) {
      throw new Error(`No worksheet found in Excel file: ${filePath}`);
    }
    logger.info(`Loaded test data from ${filePath} (sheet: ${this.sheetName})`);
  }

  /** Synchronous factory — safe to call at module scope. */
  static load(filePath: string): ExcelUtil {
    return new ExcelUtil(filePath);
  }

  private get sheet(): XLSX.WorkSheet {
    return this.workbook.Sheets[this.sheetName];
  }

  private cellText(col: string, row: number): string {
    const cell = this.sheet[`${col}${row}`];
    if (!cell || cell.v === undefined || cell.v === null) return '';
    return String(cell.v).trim();
  }

  /**
   * Reads every data row (skipping the header) into a strongly typed array.
   * Rows with an empty Test ID are skipped, so trailing blank rows in the
   * sheet don't produce phantom test cases.
   */
  getAllTestCases(): TestCase[] {
    const ref = this.sheet['!ref'];
    if (!ref) return [];
    const range = XLSX.utils.decode_range(ref);

    const cases: TestCase[] = [];
    // SheetJS uses 0-based row indices in the decoded range (range.e.r),
    // so convert to 1-based Excel row numbers for iteration.
    const endRow = (range.e && typeof range.e.r === 'number') ? range.e.r + 1 : HEADER_ROW;
    for (let r = HEADER_ROW + 1; r <= endRow; r++) {
      const testId = this.cellText(COLUMNS.testId, r);
      if (!testId) continue; // skip blank trailing rows

      cases.push({
        rowNumber: r,
        testId,
        question: this.cellText(COLUMNS.question, r),
        expectedAnswer: this.cellText(COLUMNS.expectedAnswer, r),
        actualAnswer: this.cellText(COLUMNS.actualAnswer, r),
        result: this.cellText(COLUMNS.result, r),
      });
    }

    logger.info(`Read ${cases.length} test case(s) from Excel`);
    return cases;
  }

  /**
   * Persists Step 2's output: the response captured from ChatGPT.
   * Written immediately (its own save) so it survives even if the
   * validation step (Step 3/4) later throws.
   */
  updateActualAnswer(rowNumber: number, actualAnswer: string): void {
    const cellRef = `${COLUMNS.actualAnswer}${rowNumber}`;
    this.sheet[cellRef] = { t: 's', v: actualAnswer };
    this.save();
    logger.info(`Row ${rowNumber}: Actual Answer saved`);
  }

  /**
   * Persists Step 4's output: the final PASS/FAIL verdict.
   */
  updateVerdict(rowNumber: number, result: 'PASS' | 'FAIL'): void {
    const cellRef = `${COLUMNS.result}${rowNumber}`;
    this.sheet[cellRef] = { t: 's', v: result };
    this.save();
    logger.info(`Row ${rowNumber} -> Result: ${result}`);
  }

  /** Convenience combined write, kept for callers that don't need the split. */
  updateResult(rowNumber: number, actualAnswer: string, result: 'PASS' | 'FAIL'): void {
    this.updateActualAnswer(rowNumber, actualAnswer);
    this.updateVerdict(rowNumber, result);
  }

  save(): void {
    XLSX.writeFile(this.workbook, this.filePath);
  }
}
