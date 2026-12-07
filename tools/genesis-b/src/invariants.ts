// 不変条件カタログ。各件に「期待値の出どころ」を明記する。
// source の種別: 仕様 = プロンプト/Issue 等の文書化された契約、
//               既存テスト = tests/ に既にある期待、
//               規則導出 = 上記から導いた不変条件（実装の挙動からは導いていない）。
export type SourceKind = '仕様' | '既存テスト' | '規則導出';

export interface Invariant {
  id: string;
  statement: string;
  kind: SourceKind;
  source: string; // 具体的な出どころ
  appliesTo: 'extractVoteDetails' | 'analyzeVotesByRegex' | 'parseVotes';
}

export const INVARIANTS: Invariant[] = [
  { id: 'INV-01', appliesTo: 'extractVoteDetails', kind: '仕様',
    statement: '自己投票は必ず votedAgent=null（本文・JSON・直接表現のいずれの形でも）',
    source: 'src/templates/prompts.ts:306,321「A vote for yourself is invalid and will be discarded」; tests/router.test.ts "returns null for self-vote"' },
  { id: 'INV-02', appliesTo: 'extractVoteDetails', kind: '仕様',
    statement: '候補一覧に無い（未知の）エージェント ID には解決しない',
    source: 'prompts.ts:307「Vote for exactly ONE agent from this candidate list」; VOTE_ANALYSIS_PROMPT の targetId は agent-id' },
  { id: 'INV-03', appliesTo: 'extractVoteDetails', kind: '規則導出',
    statement: '出力ドメイン: votedAgent は null、または agents に含まれ自分以外の ID のいずれか（任意の入力で）',
    source: 'INV-01 と INV-02 の合成。W-118(PR #6)「無効票を正常票として扱わない」に対応' },
  { id: 'INV-04', appliesTo: 'extractVoteDetails', kind: '規則導出',
    statement: '【根拠なし・保留ケースのみが参照】JSON 形式（自分の voterId の有効な票）が正規表現形式より優先される',
    source: 'vote-parser.ts の実装コメント「1. Try JSON parsing first」のみ。仕様・既存テストに根拠が無い（J2 監査）' },
  { id: 'INV-05', appliesTo: 'extractVoteDetails', kind: '仕様',
    statement: 'JSON 配列では voterId が自分のエントリのみを自分の票とみなす（他人のエントリの target を採用しない）',
    source: 'VOTE_ANALYSIS_PROMPT の { voterId, targetId, reason } 定義。ただし他人のみの JSON は契約が曖昧なため golden に入れず保留（HOLD-JSON-OTHERS）' },
  { id: 'INV-06', appliesTo: 'extractVoteDetails', kind: '既存テスト',
    statement: 'テキストの投票行の ID は大文字小文字を区別せず、agents 側の正規 ID を返す（JSON の voterId/targetId には適用しない）',
    source: 'tests/router.test.ts の extractVoteDetails "handles case-insensitive agent ID matching"（投票: HEKITO-001 → hekito-001）。英語ラベルは同 "handles English vote patterns"（Agent Vote: id）との組み合わせ' },
  { id: 'INV-07', appliesTo: 'extractVoteDetails', kind: '規則導出',
    statement: '保存型変換（テキスト形式の全角/半角コロン、太字の有無、敬称、日英言い換え、無関係段落の追加）は結果を変えない',
    source: 'メタモルフィック関係。期待値は変換前シード（構成上 target が確定）から引き継ぐ' },
  { id: 'INV-08', appliesTo: 'extractVoteDetails', kind: '既存テスト',
    statement: '投票表現が無い本文は votedAgent=null',
    source: 'tests/router.test.ts "handles content without vote pattern"; tests/vote-parser-regex-first.test.ts' },
  { id: 'INV-09', appliesTo: 'extractVoteDetails', kind: '規則導出',
    statement: '投票行（投票: id）が本文中の別エージェント言及より常に優先される（言及が投票行の前にあっても）',
    source: 'prompts.ts:308「Write the vote on its own line in exactly this format: 投票: [candidate-agent-id]」' },
  { id: 'INV-10', appliesTo: 'extractVoteDetails', kind: '仕様',
    statement: '複数候補の併記は契約違反（exactly ONE）。どれを採るかは未定義 → golden に入れず保留。',
    source: 'prompts.ts:307。期待値を規則で一意に決められないため hold queue 行き（INV としては「null か併記中のいずれか」の弱い性質のみ INV-03 で検査）' },
  { id: 'INV-11', appliesTo: 'analyzeVotesByRegex', kind: '既存テスト',
    statement: 'resolvedAll は「入力が空でなく、全票が非 null」のときに限り true',
    source: 'tests/vote-parser-regex-first.test.ts（"does not claim resolution…" / 空入力）' },
  { id: 'INV-12', appliesTo: 'analyzeVotesByRegex', kind: '既存テスト',
    statement: 'analyses は入力と同数で、i 番目の votedAgent は i 番目の応答の票（agentId の保持は独立した契約が無く検査しない）',
    source: 'tests/vote-parser-regex-first.test.ts: toHaveLength(2) と analyses[0] / analyses[1] の位置指定アサーション、空入力の toHaveLength(0)' },
  { id: 'INV-13', appliesTo: 'extractVoteDetails', kind: '規則導出',
    statement: '無言フォールバック禁止: 壊れた JSON・型不正な JSON・解決不能な票を「何か有効な票」にしない（null か例外ではない null を返す。throw もしない）',
    source: 'W-118 なぎ事後レビュー（yui-protocol PR #6: Boolean("false")===true で不正票が parsed 扱い）の教訓を投票パース層へ翻訳' },
  { id: 'INV-14', appliesTo: 'parseVotes', kind: '仕様',
    statement: 'parseVotes は投票行の他者 ID を返す。自己投票は null、投票表現が無ければ null',
    source: 'prompts.ts:308「投票: [candidate-agent-id]」（他者 ID）; prompts.ts:321（自己投票は無効）; 投票なし→null は同 308 の行形式からの導出' },
];
