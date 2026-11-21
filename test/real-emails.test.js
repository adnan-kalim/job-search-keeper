// Runs the parser against the owner's real confirmation emails, if they are
// on this machine (test/fixtures/local/ is git-ignored and never committed).
// Expected results were reviewed by hand; a change here means the parser's
// behaviour on real mail changed, so look at the diff before updating them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseEmail } from '../src/gmail/parse.js';

const casesUrl = new URL('./fixtures/local/real-emails.json', import.meta.url);
const expectedUrl = new URL('./fixtures/local/expected.json', import.meta.url);
const available = fs.existsSync(casesUrl) && fs.existsSync(expectedUrl);

test('real emails parse as reviewed', { skip: !available && 'no local real-email fixtures' }, () => {
  const cases = JSON.parse(fs.readFileSync(casesUrl, 'utf8'));
  const expected = JSON.parse(fs.readFileSync(expectedUrl, 'utf8'));
  const mismatches = [];
  for (const email of cases) {
    const want = expected[email.id];
    if (!want) {
      continue;
    }
    const got = parseEmail(email);
    const same = got.verdict === want.verdict && got.company === want.company && got.role === want.role;
    if (!same) {
      mismatches.push(`${email.subject}\n    want ${JSON.stringify(want)}\n    got  ${JSON.stringify({ verdict: got.verdict, company: got.company, role: got.role })}`);
    }
  }
  assert.equal(mismatches.length, 0, `\n${mismatches.join('\n')}`);
});
