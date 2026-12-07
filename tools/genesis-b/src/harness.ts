// 実行ハーネス: 生成ケースを現行コード（読み取り専用 import）で実行し、期待値と比較する。
import { extractVoteDetails, parseVotes, analyzeVotesByRegex } from '../../../src/dialogue/voting/vote-parser';
import { AGENTS, type Case } from './generate';
import { holdReason, type Ledger } from './adoption';
import ledger from '../audit/ledger.json';

export interface Result { id: string; pass: boolean; actual: unknown; expected: unknown; note?: string }

export function runCase(c: Case): Result {
  const quiet = console.warn;
  console.warn = () => {};
  try {
    const exp = c.expected!;
    if (c.kind === 'extract') {
      const r = extractVoteDetails(c.content!, c.voter, c.agents);
      const ok = r.votedAgent === exp.votedAgent && domainOk(r.votedAgent, c.voter);
      return { id: c.id, pass: ok, actual: r.votedAgent, expected: exp.votedAgent };
    }
    if (c.kind === 'parse') {
      const r = parseVotes(c.content!, c.voter);
      return { id: c.id, pass: r === exp.votedAgent, actual: r, expected: exp.votedAgent };
    }
    const r = analyzeVotesByRegex(c.responses!, AGENTS);
    const voted = r.analyses.map((a) => a.votedAgent);
    const ok = r.resolvedAll === exp.resolvedAll
      && JSON.stringify(voted) === JSON.stringify(exp.voted);
    return { id: c.id, pass: ok, actual: { resolvedAll: r.resolvedAll, voted }, expected: exp };
  } catch (e) {
    return { id: c.id, pass: false, actual: `THROW ${(e as Error).message}`, expected: c.expected, note: 'threw' };
  } finally {
    console.warn = quiet;
  }
}

// INV-03: 出力ドメイン
function domainOk(v: string | null, voter: string): boolean {
  return v === null || (AGENTS.some((a) => a.id === v) && v.toLowerCase() !== voter.toLowerCase());
}

/** 独立監査の台帳を通過した golden のみ実行 */
export function runAll(cases: Case[]): Result[] {
  return cases.filter((c) => !holdReason(c, ledger as Ledger)).map(runCase);
}
