import { generate } from '../src/generate';
import { runAll } from '../src/harness';
const cases = generate();
const res = runAll(cases);
const hold = cases.filter((c) => c.hold).length;
console.log('total', cases.length, 'golden-candidates', res.length, 'hold', hold);
for (const r of res.filter((r) => !r.pass)) console.log('FAIL', r.id, JSON.stringify(r.actual), 'expected', JSON.stringify(r.expected));
