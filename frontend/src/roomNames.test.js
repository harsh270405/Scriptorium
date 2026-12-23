import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toRoomId } from './roomNames.js';

const cases = {
  'names': {
    'two-sum': 'two-sum',
    '  friday contest ': 'friday-contest',
    'C# practice!': 'C-practice',
    'cf/1234A': 'cf-1234A',
    '???': '',
    '': '',
    ['x'.repeat(70)]: 'x'.repeat(64),
  },
  'forks': {
    'two-sum/1': 'two-sum/1',
    '/two-sum/2/1/': 'two-sum/2/1',
    'two-sum/0': 'two-sum-0',
  },
  'links': {
    'https://abc.a.free.pinggy.link/two-sum': 'two-sum',
    'https://abc.a.free.pinggy.link/two-sum/1/1?fbclid=X&utm=1#top': 'two-sum/1/1',
    'http://localhost:5173/two-sum/': 'two-sum',
    'localhost:5173/two-sum/1': 'two-sum/1',
    'abc.a.free.pinggy.link/two-sum': 'two-sum',
    'https://abc.a.free.pinggy.link/friday%20contest': 'friday-contest',
    'https://abc.a.free.pinggy.link/100%': '100',
  },
  'links without a room': {
    'https://abc.a.free.pinggy.link': '',
    'https://abc.a.free.pinggy.link/': '',
    'https://abc.a.free.pinggy.link?utm=1': '',
    'localhost:5173/': '',
  },
};

for (const [name, examples] of Object.entries(cases)) {
  test(`toRoomId: ${name}`, () => {
    for (const [typed, id] of Object.entries(examples)) assert.equal(toRoomId(typed), id, typed);
  });
}
