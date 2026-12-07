// ミュータント比較: 各ミュータントを vote-parser.ts に一時適用し、
// (A) 既存テスト群 (B) 生成スイート を実行して捕捉可否を比較する。必ず git checkout で復元する。
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MUTANTS } from './mutants';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ROOT = path.resolve(__dirname, '../../..');
const TARGET = 'src/dialogue/voting/vote-parser.ts';
const abs = path.join(ROOT, TARGET);
const EXISTING = [
  'tests/vote-parser-regex-first.test.ts', 'tests/integration-voting.test.ts', 'tests/vote-analysis.test.ts',
  'tests/voting-analysis.test.ts', 'tests/voting-systems.test.ts', 'tests/router.test.ts', 'tests/compatibility-v1-v2.test.ts',
];
const GEN = 'tools/genesis-b/tests/genesis-b.test.ts';

const restore = () => execFileSync('git', ['checkout', '--', TARGET], { cwd: ROOT });
const vitest = (files: string[], env: Record<string, string> = {}) =>
  spawnSync('npx', ['vitest', '--run', ...files], { cwd: ROOT, env: { ...process.env, ...env }, encoding: 'utf8' });
process.on('SIGINT', () => { restore(); process.exit(1); });

const original = fs.readFileSync(abs, 'utf8');
const out = '/tmp/gb-out.json';
const rows: any[] = [];
try {
  // ベースライン（無変異）
  restore();
  const baseExisting = vitest(EXISTING).status;
  vitest([GEN], { GB_OUT: out });
  const base = JSON.parse(fs.readFileSync(out, 'utf8'));
  console.log('baseline: existing exit=', baseExisting, 'generated failing=', base.failing.length);
  for (const m of MUTANTS) {
    const mutated = m.apply(original.replace(/\r\n/g, '\n'));
    if (mutated === original.replace(/\r\n/g, '\n')) throw new Error(`mutant ${m.id} did not change the source`);
    fs.writeFileSync(abs, mutated);
    const ex = vitest(EXISTING);
    fs.rmSync(out, { force: true });
    vitest([GEN], { GB_OUT: out });
    const gen = JSON.parse(fs.readFileSync(out, 'utf8'));
    const newFails: string[] = gen.failing.filter((f: string) => !base.failing.includes(f));
    const compiled = !/SyntaxError|Transform failed/.test(ex.stdout + ex.stderr);
    rows.push({ id: m.id, desc: m.desc, compiled, existingCaught: ex.status !== 0, generatedCaught: newFails.length > 0, newFails });
    restore();
  }
} finally {
  restore();
}
fs.writeFileSync(path.join(__dirname, '../mutant-report.json'), JSON.stringify(rows, null, 2));
console.table(rows.map((r) => ({ id: r.id, compiled: r.compiled, existing: r.existingCaught, generated: r.generatedCaught, n: r.newFails.length })));
