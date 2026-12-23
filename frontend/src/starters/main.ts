import { readFileSync } from 'fs';

const data: number[] = readFileSync(0, 'utf8').split(/\s+/).filter(Boolean).map(Number);
const n = data[0] ?? 0;
const a = data.slice(1, n + 1);

console.log(a.reduce((sum, x) => sum + x, 0));
