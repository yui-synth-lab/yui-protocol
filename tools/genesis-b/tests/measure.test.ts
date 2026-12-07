import { describe, it, expect } from 'vitest';
import { classify } from '../scripts/measure';

const report = (status: string, assertions: Array<{ status: string; fullName: string }>) =>
  JSON.stringify({ numPassedTests: assertions.filter((a) => a.status === 'passed').length, numPendingTests: 0,
    testResults: [{ name: 'x.test.ts', status, assertionResults: assertions }] });
const ok = report('passed', [{ status: 'passed', fullName: 'a' }]);
const ng = report('failed', [{ status: 'failed', fullName: 'b' }]);

describe('Genesis B: mutant measurement', () => {
  it('counts only actually failed tests as a catch, and records them', () => {
    expect(classify({ status: 0, signal: null, report: ok }).kind).toBe('pass');
    expect(classify({ status: 1, signal: null, report: ng })).toMatchObject({ kind: 'fail', failedTests: ['b'] });
  });
  it.each([
    ['spawn failure', { status: null, signal: null, error: new Error('ENOENT'), report: null }],
    ['signal', { status: null, signal: 'SIGTERM', report: ng }],
    ['no report', { status: 1, signal: null, report: null }],
    ['suite failed to load', { status: 1, signal: null, report: report('failed', []) }],
    ['non-zero exit without failed tests', { status: 1, signal: null, report: ok }],
  ])('treats %s as a measurement error', (_n, run) => {
    expect(classify(run).kind).toBe('error');
  });
});
