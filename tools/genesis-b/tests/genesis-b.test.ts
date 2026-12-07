import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { generate } from '../src/generate';
import { runAll } from '../src/harness';
import { INVARIANTS } from '../src/invariants';
import { KNOWN_DEFECTS } from '../src/known-defects';

const cases = generate();
const results = runAll(cases);
const failing = results.filter((r) => !r.pass).map((r) => r.id).sort();

if (process.env.GB_OUT) {
  fs.writeFileSync(process.env.GB_OUT, JSON.stringify({ total: cases.length, hold: cases.filter((c) => c.hold).length, failing }));
}

describe('Genesis B: invariant catalog', () => {
  it('has 10-15 invariants, each with a stated source of expectation', () => {
    expect(INVARIANTS.length).toBeGreaterThanOrEqual(10);
    expect(INVARIANTS.length).toBeLessThanOrEqual(15);
    for (const i of INVARIANTS) {
      expect(i.source.length).toBeGreaterThan(10);
      expect(['仕様', '既存テスト', '規則導出']).toContain(i.kind);
    }
  });
});

describe('Genesis B: generated cases', () => {
  it('has 50-100 cases with unique ids', () => {
    expect(cases.length).toBeGreaterThanOrEqual(50);
    expect(cases.length).toBeLessThanOrEqual(100);
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
  });
  it('hold-queue cases carry no expectation; golden cases always do (no LLM/impl-derived expectations)', () => {
    for (const c of cases) {
      if (c.hold) expect(c.expected).toBeUndefined();
      else expect(c.expected).toBeDefined();
    }
  });
  it('hold queue is under half of all cases', () => {
    expect(cases.filter((c) => c.hold).length / cases.length).toBeLessThan(0.5);
  });
  it('every case references only catalogued invariants', () => {
    const ids = new Set(INVARIANTS.map((i) => i.id));
    for (const c of cases) for (const i of c.inv) expect(ids.has(i)).toBe(true);
  });
});

describe('Genesis B: golden suite vs current vote-parser', () => {
  it('failing set equals the triaged known-defect set (any new failure = regression)', () => {
    expect(failing).toEqual(Object.keys(KNOWN_DEFECTS).sort());
  });
  const defects = new Set(Object.keys(KNOWN_DEFECTS));
  for (const r of results) {
    if (defects.has(r.id)) continue;
    it(`golden: ${r.id}`, () => {
      expect(r.actual).toEqual(r.expected);
    });
  }
});
