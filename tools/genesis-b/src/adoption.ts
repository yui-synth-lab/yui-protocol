// 生成と採否の分離: golden に採用するのは、独立監査の台帳（audit/ledger.json）にある
// 「監査したときと同じ入力・期待値」で一致判定されたケースだけ。それ以外はすべて保留。
// 台帳を書き換える処理は意図的に置かない（生成側が自分で採用できないようにする）。
import { createHash } from 'node:crypto';
import type { Case } from './generate';

export interface LedgerEntry { fingerprint: string; verdict: 'match' | 'mismatch'; audit: string }
export interface Ledger {
  audits: Record<string, { auditor: string; auditedCommit: string; record: string; transcribedBy: string }>;
  cases: Record<string, LedgerEntry>;
}

// キー順に依存しない直列化
const canon = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canon).join(',')}]`
    : v && typeof v === 'object'
      ? `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([k, x]) => `${JSON.stringify(k)}:${canon(x)}`).join(',')}}`
      : JSON.stringify(v);

/** 入力と期待値の指紋（根拠参照 inv や分類は含めない） */
export function fingerprint(c: Case): string {
  const { kind, voter, agents, content, responses, expected } = c;
  return createHash('sha256').update(canon({ kind, voter, agents, content, responses, expected })).digest('hex');
}

/** 保留なら理由、golden に採用できるなら null */
export function holdReason(c: Case, ledger: Ledger): string | null {
  if (c.hold) return c.hold;
  if (!c.expected) return '期待値なし';
  const e = ledger.cases[c.id];
  if (!e) return '未監査';
  if (!e.audit || !ledger.audits || !Object.hasOwn(ledger.audits, e.audit) || !ledger.audits[e.audit]) {
    return '対応する監査記録なし';
  }
  if (e.fingerprint !== fingerprint(c)) return '監査後に入力または期待値が変更された';
  if (e.verdict !== 'match') return '独立監査の導出と食い違い';
  return null;
}
