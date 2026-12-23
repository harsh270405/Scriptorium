import { useEffect, useRef, useState } from 'react';
import { Replay } from './icons';

// A real program: the largest sum of neighbouring numbers. The first draft
// starts from 0, which is wrong when every number is negative, so it is fixed.
const PROGRAM = [
  'n = int(input())',
  'a = list(map(int, input().split()))',
  'best = cur = 0',
  'for x in a[1:]:',
  '    cur = max(x, cur + x)',
  '    best = max(best, cur)',
  'print(best)',
];
const FIX = { line: 2, keep: 'best = cur = ', wrong: '0', right: 'a[0]' };

// Two people type at once: one from the top, one from further down.
const PAUSE = 160;
const schedule = (lines, start, perCharacter) => {
  let at = start;
  return lines.map((line) => {
    const entry = { line, at, perCharacter };
    at += PROGRAM[line].length * perCharacter + PAUSE;
    return { ...entry, end: at };
  });
};
const FIRST_PERSON = schedule([0, 1, 2, 3], 500, 46);
const SECOND_PERSON = schedule([4, 5, 6], 1500, 54);
const TYPING = [...FIRST_PERSON, ...SECOND_PERSON];
const FIX_AT = Math.max(...TYPING.map(({ end }) => end)) + 500;
const RUN_AT = FIX_AT + 1300;
const DONE_AT = RUN_AT + 700;

/** The animation is a function of elapsed time, so any moment can be drawn directly. */
const sceneAt = (time) => {
  const lines = PROGRAM.map(() => '');
  for (const { line, at, perCharacter } of TYPING) {
    lines[line] = PROGRAM[line].slice(0, Math.max(0, Math.floor((time - at) / perCharacter)));
  }
  let caret = FIRST_PERSON.filter(({ at }) => time >= at).at(-1)?.line ?? 0;
  if (time >= FIX_AT) {
    caret = FIX.line;
    const typed = Math.max(0, Math.floor((time - FIX_AT - 350) / 110));
    lines[FIX.line] = FIX.keep + (time < FIX_AT + 200 ? FIX.wrong : FIX.right.slice(0, typed));
  }
  return { lines, caret, status: time < RUN_AT ? 'idle' : time < DONE_AT ? 'running' : 'done' };
};

const TOKENS = /(\b(?:for|in)\b)|(\b(?:int|input|list|map|max|print|split)\b)|(\b\d+\b)/g;
const highlight = (text) => {
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(TOKENS)) {
    const kind = match[1] ? 'keyword' : match[2] ? 'function' : 'number';
    parts.push(text.slice(last, match.index));
    parts.push(<span key={match.index} className={`code-${kind}`}>{match[0]}</span>);
    last = match.index + match[0].length;
  }
  return [...parts, text.slice(last)];
};

const prefersStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function HeroDemo() {
  const [isStill] = useState(prefersStill);
  const [time, setTime] = useState(isStill ? DONE_AT : 0);
  const [take, setTake] = useState(0);
  const cardRef = useRef(null);

  useEffect(() => {
    if (isStill) return undefined;
    let elapsed = 0;
    let last = null;
    let request = 0;

    const frame = (now) => {
      elapsed += last === null ? 0 : Math.min(now - last, 100);
      last = now;
      setTime(elapsed);
      if (elapsed < DONE_AT) request = requestAnimationFrame(frame);
    };
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(request);
      last = null;
      if (entry.isIntersecting && elapsed < DONE_AT) request = requestAnimationFrame(frame);
    });
    observer.observe(cardRef.current);
    return () => {
      cancelAnimationFrame(request);
      observer.disconnect();
    };
  }, [isStill, take]);

  const replay = () => {
    setTime(0);
    setTake(take + 1);
  };

  const { lines, caret, status } = sceneAt(time);
  const isDone = status === 'done';

  return (
    <figure className="demo" ref={cardRef}>
      <figcaption className="visually-hidden">
        Example: two people write a Python program at the same time, one line is corrected, and running it prints 9.
      </figcaption>
      <div className="demo-bar" aria-hidden="true">
        <span>script.py</span>
        <span>Input: 5 / 2 -3 4 5 -1</span>
      </div>
      <ol className="demo-code" aria-hidden="true">
        {lines.map((text, index) => (
          <li key={index}>
            {highlight(text)}
            {index === caret && !isDone && <span className="demo-caret" />}
          </li>
        ))}
      </ol>
      <div className="demo-output">
        <span aria-hidden="true">
          {status === 'running' ? 'Running...' : 'Output'}
          {isDone && <strong>9</strong>}
        </span>
        {isDone && !isStill && (
          <button type="button" onClick={replay} aria-label="Replay the example"><Replay /></button>
        )}
      </div>
    </figure>
  );
}
