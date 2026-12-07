// ミュータント比較: 各ミュータントを vote-parser.ts に一時適用し、
// (A) 既存テスト群 (B) 生成スイート を実行して捕捉可否を比較する。必ず git checkout で復元する。
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MUTANTS } from './mutants';
import { classify, type Outcome } from './measure';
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'genesis-b-'));
let runNo = 0;
// 実行ごとに別の出力先を使い、前回の結果を読み込まないようにする
function vitest(files: string[], env: Record<string, string> = {}): { outcome: Outcome; dir: string } {
  const dir = path.join(tmp, String(++runNo));
  fs.mkdirSync(dir);
  const report = path.join(dir, 'vitest.json');
  const r = spawnSync('npx', ['vitest', '--run', '--reporter=json', `--outputFile=${report}`, ...files],
    { cwd: ROOT, env: { ...process.env, GB_OUT: path.join(dir, 'gb.json'), ...env }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { dir, outcome: classify({ status: r.status, signal: r.signal, error: r.error,
    report: fs.existsSync(report) ? fs.readFileSync(report, 'utf8') : null }) };
}
function measure(files: string[], label: string) {
  const { outcome, dir } = vitest(files);
  if (outcome.kind === 'error') throw new Error(`計測失敗 (${label}): ${outcome.reason}`);
  return { outcome, dir };
}
const failingCases = (dir: string): string[] => JSON.parse(fs.readFileSync(path.join(dir, 'gb.json'), 'utf8')).failing;
process.on('SIGINT', () => { restore(); process.exit(1); });

const original = fs.readFileSync(abs, 'utf8');
const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
const rows: any[] = [];
let baseline: unknown;
try {
  // ベースライン（無変異）。両方とも成功しなければ中止する
  restore();
  const baseExisting = measure(EXISTING, 'baseline existing').outcome;
  const baseGen = measure([GEN], 'baseline generated');
  if (baseExisting.kind !== 'pass' || baseGen.outcome.kind !== 'pass') {
    throw new Error(`基準実行が失敗: ${JSON.stringify({ existing: baseExisting, generated: baseGen.outcome })}`);
  }
  const baseFailing = failingCases(baseGen.dir); // 既知欠陥
  baseline = { existing: baseExisting, generated: { ...baseGen.outcome, knownDefects: baseFailing } };
  console.log('baseline:', JSON.stringify(baseline));
  for (const m of MUTANTS) {
    const mutated = m.apply(original.replace(/\r\n/g, '\n'));
    if (mutated === original.replace(/\r\n/g, '\n')) throw new Error(`mutant ${m.id} did not change the source`);
    fs.writeFileSync(abs, mutated);
    const ex = measure(EXISTING, `${m.id} existing`).outcome;
    const gen = measure([GEN], `${m.id} generated`);
    const newFails = failingCases(gen.dir).filter((f) => !baseFailing.includes(f));
    rows.push({ id: m.id, desc: m.desc,
      existingCaught: ex.kind === 'fail', existingFailedTests: ex.kind === 'fail' ? ex.failedTests : [],
      generatedCaught: newFails.length > 0, newFails });
    restore();
  }
} finally {
  restore();
  fs.rmSync(tmp, { recursive: true, force: true });
}
fs.writeFileSync(path.join(__dirname, '../mutant-report.json'),
  JSON.stringify({ head, existingFiles: EXISTING, baseline, mutants: rows }, null, 2) + '\n');
console.table(rows.map((r) => ({ id: r.id, existing: r.existingCaught, generated: r.generatedCaught, n: r.newFails.length })));
