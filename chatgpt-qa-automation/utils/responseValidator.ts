/**
 * responseValidator.ts
 * -----------------------------------------------------------------------
 * Step 3 of the assignment: ask ChatGPT itself to judge whether the
 * Actual Answer (captured in Step 2) is semantically equivalent to the
 * Expected Answer from the test data.
 *
 * Design notes on the prompt:
 *  - Forces a strict, single-token verdict on its own line so parsing
 *    is deterministic (no need to fuzzy-match prose like "yes, these
 *    match roughly").
 *  - Explicitly asks for SEMANTIC equivalence, not string equality —
 *    e.g. "New Delhi" vs "the capital of India is New Delhi." should
 *    both PASS.
 *  - Includes a one-sentence justification requirement. This is not
 *    parsed by the framework, but it is logged and surfaced in the
 *    HTML report, which makes failures human-auditable instead of a
 *    black-box PASS/FAIL.
 *  - Uses clearly delimited blocks for the two answers so the model
 *    can't confuse instruction text with answer content.
 * -----------------------------------------------------------------------
 */

export function buildValidationPrompt(expectedAnswer: string, actualAnswer: string): string {
  return [
    'You are acting as an automated QA test oracle.',
    'Compare the two answers below and decide if they are semantically equivalent',
    '(i.e. they convey the same factual meaning), even if the wording, phrasing,',
    'punctuation, or level of detail differs. Minor extra context in the actual',
    'answer should NOT cause a mismatch as long as the core fact is correct.',
    '',
    'Expected Answer:',
    '"""',
    expectedAnswer,
    '"""',
    '',
    'Actual Answer:',
    '"""',
    actualAnswer,
    '"""',
    '',
    'Respond in EXACTLY this format, with nothing before it:',
    'Verdict: PASS  (or)  Verdict: FAIL',
    'Reason: <one concise sentence explaining why>',
  ].join('\n');
}

export interface ValidationVerdict {
  result: 'PASS' | 'FAIL';
  reason: string;
}

/**
 * Parses the model's free-text reply into a deterministic verdict.
 * Falls back to a conservative FAIL (with a logged reason) if the model
 * didn't follow the requested format, so a malformed reply never
 * silently counts as a pass.
 */
export function parseValidationVerdict(responseText: string): ValidationVerdict {
  const verdictMatch = responseText.match(/Verdict:\s*(PASS|FAIL)/i);
  const reasonMatch = responseText.match(/Reason:\s*(.+)/i);

  if (!verdictMatch) {
    return {
      result: 'FAIL',
      reason: `Could not parse a verdict from ChatGPT's response: "${responseText.slice(0, 200)}"`,
    };
  }

  return {
    result: verdictMatch[1].toUpperCase() as 'PASS' | 'FAIL',
    reason: reasonMatch ? reasonMatch[1].trim() : '(no reason provided)',
  };
}
