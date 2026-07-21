import * as assert from 'assert';
import * as path from 'path';
import { ExcelUtil } from '../utils/excelUtil';

const testDataPath = path.join(__dirname, '..', 'data', 'TestData.xlsx');
const excelUtil = ExcelUtil.load(testDataPath);
const testCases = excelUtil.getAllTestCases();

assert.strictEqual(testCases.length, 3, `Expected 3 test cases, found ${testCases.length}`);
assert.deepStrictEqual(
  testCases.map((tc) => ({ testId: tc.testId, question: tc.question, expectedAnswer: tc.expectedAnswer })),
  [
    { testId: 'TC001', question: 'What is the capital of Saudi Arabia?', expectedAnswer: 'Riyadh' },
    { testId: 'TC002', question: 'What is the capital of India?', expectedAnswer: 'New Delhi' },
    { testId: 'TC003', question: 'What is 10 + 20?', expectedAnswer: '30' },
  ]
);

console.log('Excel data validation passed');
