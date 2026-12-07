import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { generate } from '../src/generate';
import { runAll } from '../src/harness';
import { INVARIANTS } from '../src/invariants';
import { KNOWN_DEFECTS } from '../src/known-defects';
import { holdReason, type Ledger } from '../src/adoption';
import ledgerJson from '../audit/ledger.json';

const ledger = ledgerJson as Ledger;
const cases = generate();
const held = cases.filter((c) => holdReason(c, ledger));
const results = runAll(cases);
const failing = results.filter((r) => !r.pass).map((r) => r.id).sort();

if (process.env.GB_OUT) {
  fs.writeFileSync(process.env.GB_OUT, JSON.stringify({ total: cases.length, hold: held.length, failing }));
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
  it('cases held at generation time carry no expectation; all others carry a candidate one', () => {
    for (const c of cases) {
      if (c.hold) expect(c.expected).toBeUndefined();
      else expect(c.expected).toBeDefined();
    }
  });
  it('hold queue is under half of all cases', () => {
    expect(held.length / cases.length).toBeLessThan(0.5);
  });
  it('every case references only catalogued invariants', () => {
    const ids = new Set(INVARIANTS.map((i) => i.id));
    for (const c of cases) for (const i of c.inv) expect(ids.has(i)).toBe(true);
  });
});

describe('Genesis B: adoption requires an independent audit', () => {
  const golden = cases.find((c) => !holdReason(c, ledger))!;
  it('holds an unaudited candidate', () => {
    expect(holdReason({ ...golden, id: 'new.candidate' }, ledger)).toBe('未監査');
  });
  it('holds a candidate whose input or expectation changed after the audit', () => {
    for (const changed of [{ ...golden, content: `${golden.content} ` }, { ...golden, expected: { votedAgent: null } }]) {
      expect(holdReason(changed, ledger)).toBe('監査後に入力または期待値が変更された');
    }
  });
  it('holds a candidate the auditor disagreed with', () => {
    const disputed: Ledger = { ...ledger, cases: { [golden.id]: { ...ledger.cases[golden.id], verdict: 'mismatch' } } };
    expect(holdReason(golden, disputed)).toBe('独立監査の導出と食い違い');
  });
  it('holds a candidate when the audit record is missing from ledger.audits', () => {
    const emptyAudits: Ledger = { ...ledger, audits: {} };
    expect(holdReason(golden, emptyAudits)).toBe('対応する監査記録なし');
  });
  it('holds a candidate when entry.audit references a nonexistent audit key', () => {
    const brokenRef: Ledger = {
      ...ledger,
      cases: { ...ledger.cases, [golden.id]: { ...ledger.cases[golden.id], audit: 'nonexistent-audit' } },
    };
    expect(holdReason(golden, brokenRef)).toBe('対応する監査記録なし');
  });
  it('every case not held at generation time has passed the audit', () => {
    expect(held.filter((c) => !c.hold).map((c) => c.id)).toEqual([]);
  });
  it('golden cases never rest on the ungrounded INV-04, and parse cases cite parseVotes contracts', () => {
    const target = new Map(INVARIANTS.map((i) => [i.id, i.appliesTo]));
    for (const c of cases.filter((c) => !holdReason(c, ledger))) {
      expect(c.inv).not.toContain('INV-04');
      if (c.kind === 'parse') for (const i of c.inv) expect(target.get(i)).toBe('parseVotes');
    }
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
