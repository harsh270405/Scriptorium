import { useEffect, useRef, useState } from 'react';
import { runCode } from './runCode';
import { load, save } from './storage';
import { judge, NOT_RUN } from './verdict';

export const MAX_TESTS = 10; // As in execution/runner/views.py.

let lastId = 0;
const newTest = ({ input = '', expected = '' } = {}) => {
  lastId += 1;
  return { id: lastId, input, expected, result: null };
};

const saveTests = (roomId, generation, tests) => save(
  `tests:${roomId}`,
  tests.some(({ input, expected }) => input || expected)
    ? { generation, tests: tests.map(({ input, expected }) => ({ input, expected })) }
    : null,
);

/**
 * Your own test cases for a room and their results. Nobody else sees them.
 *
 * `failure` is set instead of any results when the program couldn't run at all.
 */
export function useTests(roomId) {
  const [tests, setTests] = useState(() => [newTest()]);
  const [selectedId, setSelectedId] = useState(tests[0].id);
  const [failure, setFailure] = useState(null);
  const [isRunning, setIsRunning] = useState(false);
  const generationRef = useRef(null);
  const runRef = useRef(null);
  const isTouchedRef = useRef(false); // You used the tests since the last run started.
  const selected = tests.find(({ id }) => id === selectedId);

  useEffect(() => () => runRef.current?.abort(), []);

  /** Bring back the saved tests, unless they are from an expired room with this URL. */
  const open = (generation) => {
    generationRef.current = generation;
    const saved = load(`tests:${roomId}`);
    if (saved?.generation !== generation) return;
    const opened = saved.tests.map((test) => newTest(test));
    setTests(opened);
    setSelectedId(opened[0].id);
  };

  const copyTo = (forkId, generation) => saveTests(forkId, generation, tests);

  const change = (next) => {
    isTouchedRef.current = true;
    setTests(next);
    if (generationRef.current) saveTests(roomId, generationRef.current, next);
  };

  const edit = (values) => change(tests.map((test) => {
    if (test !== selected) return test;
    // The output stays visible, but says nothing about a different input.
    const isOld = test.result?.isOld || 'input' in values;
    return { ...test, ...values, result: test.result && { ...test.result, isOld } };
  }));

  const select = (id) => {
    isTouchedRef.current = true;
    setSelectedId(id);
  };

  const add = () => {
    const test = newTest();
    change([...tests, test]);
    setSelectedId(test.id);
  };

  const remove = () => {
    const index = tests.indexOf(selected);
    const next = tests.filter((test) => test !== selected);
    change(next);
    setSelectedId(next[Math.min(index, next.length - 1)].id);
  };

  const run = async ({ language, code }) => {
    const controller = new AbortController();
    runRef.current = controller;
    isTouchedRef.current = false;
    setIsRunning(true);
    setFailure(null);
    setTests(tests.map((test) => ({ ...test, result: null })));
    try {
      const { problem, output, runs } = await runCode(
        { language, code, inputs: tests.map(({ input }) => input) }, controller.signal);
      if (problem) {
        setFailure({ problem, output });
      } else {
        const finished = tests.map((test, index) => ({ ...test, result: runs[index] ?? NOT_RUN }));
        // Tests can be changed, added and removed during a run.
        setTests((current) => current.map((test) => {
          const done = finished.find(({ id }) => id === test.id);
          return done ? { ...test, result: { ...done.result, isOld: done.input !== test.input } } : test;
        }));
        const failed = finished.filter((test) => judge(test).isGood === false).map(({ id }) => id);
        if (failed.length && !isTouchedRef.current) setSelectedId((id) => (failed.includes(id) ? id : failed[0]));
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setFailure({ problem: 'Could not run', output: error.message });
    }
    setIsRunning(false);
  };

  return {
    tests, selected, failure, isRunning, open, copyTo, select, edit, add, remove, run,
  };
}
