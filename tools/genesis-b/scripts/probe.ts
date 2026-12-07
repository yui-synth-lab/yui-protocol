import { generate } from '../src/generate';
import { runAll } from '../src/harness';
const cases = generate();
const res = runAll(cases);
const hold = cases.length - res.length;
console.log('total', cases.length, 'golden', res.length, 'hold', hold);
for (const r of res.filter((r) => !r.pass)) console.log('FAIL', r.id, JSON.stringify(r.actual), 'expected', JSON.stringify(r.expected));
