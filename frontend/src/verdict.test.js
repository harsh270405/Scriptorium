import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firstWrongLine, judge, NOT_RUN } from './verdict.js';

test('firstWrongLine ignores spaces and blank lines at the end', () => {
  for (const [output, expected] of [
    ['9', '9'], ['9', '9\n'], ['9\n\n', '9'], ['1 2 \n3', '1 2\n3  '], ['  *\n ***', '  *\n ***\n'], ['1\r\n2', '1\n2'],
  ]) assert.equal(firstWrongLine(output, expected), -1, JSON.stringify([output, expected]));
});

test('firstWrongLine finds the first difference', () => {
  for (const [output, expected, line] of [
    ['7', '9', 0], ['', '9', 0], ['1\n2\n4', '1\n2\n3', 2], ['1\n2', '1\n2\n3', 2], ['1\n2\n3', '1\n2', 2],
    ['1\n\n2', '1\n2', 1], ['*', '  *', 0], ['YES', 'Yes', 0],
  ]) assert.equal(firstWrongLine(output, expected), line, JSON.stringify([output, expected]));
});

test('judge', () => {
  const run = (change) => ({ output: '9', errors: '', problem: null, seconds: 0.016, ...change });
  assert.deepEqual(judge({ result: null, expected: '9' }), { label: '', isGood: null, wrongLine: -1 });
  assert.deepEqual(judge({ result: run(), expected: ' \n' }), { label: '0.02 s', isGood: null, wrongLine: -1 });
  assert.deepEqual(judge({ result: run(), expected: '9' }), { label: 'Passed · 0.02 s', isGood: true, wrongLine: -1 });
  assert.deepEqual(judge({ result: run(), expected: '7' }), { label: 'Wrong answer · 0.02 s', isGood: false, wrongLine: 0 });
  assert.deepEqual(judge({ result: run({ isOld: true }), expected: '7' }), { label: 'Input changed', isGood: null, wrongLine: -1 });
  assert.deepEqual(judge({ result: NOT_RUN, expected: '7' }), { label: 'Not run', isGood: null, wrongLine: -1 });
  // A crash fails the test even if the right answer was printed first.
  assert.deepEqual(judge({ result: run({ problem: 'Exit code 1' }), expected: '9' }),
    { label: 'Exit code 1 · 0.02 s', isGood: false, wrongLine: -1 });
  assert.deepEqual(judge({ result: run({ problem: 'Time limit (8 s)', seconds: null }), expected: '' }),
    { label: 'Time limit (8 s)', isGood: false, wrongLine: -1 });
});
