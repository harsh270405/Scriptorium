/** The result of a test that was skipped because an earlier one was stopped. */
export const NOT_RUN = { output: '', errors: '', problem: 'Not run', seconds: null };

// Spaces at the end of a line and blank lines at the end don't count.
const toLines = (text) => text.trimEnd().split('\n').map((line) => line.trimEnd());

/** The first line of `output` that isn't as expected, counting from 0, or -1. */
export const firstWrongLine = (output, expected) => {
  const actual = toLines(output);
  const wanted = toLines(expected);
  const length = Math.max(actual.length, wanted.length);
  return Array.from({ length }).findIndex((_, line) => actual[line] !== wanted[line]);
};

/**
 * What to say about one test: `label` for people, `isGood` as true, false or
 * null when there is nothing to judge, and `wrongLine` or -1.
 */
export const judge = ({ result, expected }) => {
  if (!result) return { label: '', isGood: null, wrongLine: -1 };
  if (result.isOld) return { label: 'Input changed', isGood: null, wrongLine: -1 };
  if (result.problem === NOT_RUN.problem) return { label: result.problem, isGood: null, wrongLine: -1 };
  const time = result.seconds === null ? '' : `${result.seconds.toFixed(2)} s`;
  const verdict = (name, isGood, wrongLine = -1) => (
    { label: [name, time].filter(Boolean).join(' · '), isGood, wrongLine }
  );
  if (result.problem) return verdict(result.problem, false);
  if (!expected.trim()) return verdict('', null);
  const wrongLine = firstWrongLine(result.output, expected);
  return wrongLine < 0 ? verdict('Passed', true) : verdict('Wrong answer', false, wrongLine);
};
