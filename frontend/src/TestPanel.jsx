import { useRef } from 'react';
import { Check, Cross, Plus, Trash } from './icons';
import { MAX_TESTS } from './useTests';
import { judge, NOT_RUN } from './verdict';

export function TestPanel({ tests, selected, select, edit, add, remove }) {
  const inputRef = useRef(null);
  const removeLabel = `Remove test ${tests.indexOf(selected) + 1}`;

  const addTest = () => {
    add();
    inputRef.current.focus();
  };

  return (
    <section className="room-panel test-panel" aria-label="Tests">
      <div className="panel-title">
        <span>Tests</span>
        <div className="test-tabs">
          {tests.map((test, index) => {
            const { label, isGood } = judge(test);
            return (
              <button
                key={test.id}
                type="button"
                className="test-tab"
                aria-pressed={test === selected}
                title={label || undefined}
                onClick={() => select(test.id)}
              >
                <span className="visually-hidden">Test </span>{index + 1}
                {isGood === true && <span className="is-good"><Check /><span className="visually-hidden"> passed</span></span>}
                {isGood === false && <span className="is-bad"><Cross /><span className="visually-hidden"> failed</span></span>}
              </button>
            );
          })}
          {tests.length < MAX_TESTS && (
            <button type="button" className="icon-button" onClick={addTest} aria-label="Add a test" title="Add a test"><Plus /></button>
          )}
        </div>
        {tests.length > 1 && (
          <button type="button" className="icon-button" onClick={remove} aria-label={removeLabel} title={removeLabel}><Trash /></button>
        )}
      </div>
      <label htmlFor="test-input">Input</label>
      <textarea
        id="test-input"
        ref={inputRef}
        value={selected.input}
        onChange={(event) => edit({ input: event.target.value })}
        spellCheck="false"
      />
      <label htmlFor="test-expected">Expected output (optional)</label>
      <textarea
        id="test-expected"
        value={selected.expected}
        onChange={(event) => edit({ expected: event.target.value })}
        spellCheck="false"
      />
    </section>
  );
}

/** The output, with the first line that isn't as expected marked. */
function Lines({ output, expected, wrongLine }) {
  if (wrongLine < 0) return output;
  const lines = output.split('\n');
  return (
    <>
      {lines.slice(0, wrongLine).join('\n')}
      <mark title="The first line that differs from the expected output">
        {lines[wrongLine] ?? <span>Missing: {expected.split('\n')[wrongLine]}</span>}
      </mark>
      {lines.slice(wrongLine + 1).join('\n')}
    </>
  );
}

export function OutputPanel({ selected, failure, isRunning }) {
  const { result } = selected;
  const verdict = failure ? { label: failure.problem, isGood: false, wrongLine: -1 } : judge(selected);
  const output = failure?.output ?? result?.output;

  let note = '';
  if (isRunning) note = 'Running...';
  else if (!failure && !result) note = 'Run the code to see its output here.';
  else if (result?.problem === NOT_RUN.problem) note = 'An earlier test was stopped, so this one did not run.';
  else if (!output && !result?.errors) note = 'The program printed nothing.';

  return (
    <section className="room-panel" aria-label="Output">
      <div className="panel-title">
        <span>Output</span>
        <span className={verdict.isGood === false ? 'verdict is-bad' : verdict.isGood ? 'verdict is-good' : 'verdict'} role="status">
          {!isRunning && verdict.label}
        </span>
      </div>
      <div className={result?.isOld ? 'output is-old' : 'output'}>
        {note ? <p>{note}</p> : (
          <>
            {output && <pre><Lines output={output} expected={selected.expected} wrongLine={verdict.wrongLine} /></pre>}
            {result?.errors && <><h2>Error output</h2><pre>{result.errors}</pre></>}
          </>
        )}
      </div>
    </section>
  );
}
