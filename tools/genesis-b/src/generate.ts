// 入力生成器（決定的・LLM 不使用）。
// 期待値は (a) 構成時に target が確定するシードからの引き継ぎ、(b) カタログの規則、のみで決める。
// 現行コードの出力は期待値の決定に一切使わない。規則で決まらないケースは hold に回す。
// ここの expected は「候補」。golden への採用は独立監査の台帳（audit/ledger.json）が決める（adoption.ts）。
import type { Agent } from './types';

export interface Case {
  id: string;
  kind: 'extract' | 'analyze' | 'parse';
  klass: 'seed' | 'preserve' | 'break' | 'rule';
  inv: string[];
  voter: string;
  agents: Agent[];
  content?: string;
  responses?: Array<{ agentId: string; content: string }>;
  expected?: { votedAgent?: string | null; resolvedAll?: boolean; voted?: Array<string | null> };
  hold?: string; // 生成時点で保留と分かっているもの。expected は持たない
  parent?: string;
  transform?: string;
}

export const AGENTS: Agent[] = [
  { id: 'hekito-001', name: '碧統' },
  { id: 'eiro-001', name: '慧露' },
  { id: 'kanshi-001', name: '観至' },
  { id: 'yoga-001', name: '陽雅' },
  { id: 'yui-000', name: '結心' },
];
const byId = (id: string) => AGENTS.find((a) => a.id === id)!;

const PAIRS: Array<[string, string]> = [
  ['eiro-001', 'hekito-001'],
  ['kanshi-001', 'yoga-001'],
  ['yui-000', 'eiro-001'],
];

interface Style {
  colon: ':' | '：';
  bold: boolean;
  hon: '' | '氏' | 'さん' | '様';
  lang: 'ja' | 'en';
  pad: 'none' | 'before' | 'after';
  json: 'only' | 'before' | 'after';
}
const BASE: Style = { colon: ':', bold: false, hon: '', lang: 'ja', pad: 'none', json: 'only' };
const PAD = '今日の議論は有意義でした。論点がかなり整理できたと思います。';

type Form = 'line' | 'direct-id' | 'direct-name' | 'json';

function render(form: Form, voter: string, target: string, s: Style): string {
  const t = byId(target);
  let core: string;
  switch (form) {
    case 'line': {
      const key = s.lang === 'ja' ? '投票' : 'Vote';
      const reasonKey = s.lang === 'ja' ? '理由' : 'Reason';
      const line = `${key}${s.colon} ${t.id}`;
      core = `${s.bold ? `**${line}**` : line}\n${reasonKey}${s.colon} 総合的な視点で議論をまとめられるため`;
      break;
    }
    case 'direct-id':
      core = `${t.id}${s.hon}に投票します。理由は議論の整理が的確だったからです。`;
      break;
    case 'direct-name':
      core = `${t.name}${s.hon}に投票します。理由は議論の整理が的確だったからです。`;
      break;
    case 'json': {
      const j = JSON.stringify([{ voterId: voter, targetId: target, reason: '整理が的確だった' }]);
      core = s.json === 'only' ? j : s.json === 'before' ? `以下が私の投票です。\n${j}` : `${j}\n以上です。`;
      break;
    }
  }
  if (s.pad === 'before') return `${PAD}\n\n${core}`;
  if (s.pad === 'after') return `${core}\n\n${PAD}`;
  return core;
}

// 保存型変換: 1つずつ適用（形式ごとに意味を保てる変換だけを許す）
function transformsFor(form: Form): Array<[string, Partial<Style>]> {
  const common: Array<[string, Partial<Style>]> = [['pad-before', { pad: 'before' }], ['pad-after', { pad: 'after' }]];
  switch (form) {
    case 'line':
      return [...common, ['fullwidth-colon', { colon: '：' }], ['bold', { bold: true }],
        ['en-paraphrase', { lang: 'en' }], ['en-bold-fullwidth', { lang: 'en', bold: true, colon: '：' }]];
    case 'direct-id':
    case 'direct-name':
      return [...common, ['hon-氏', { hon: '氏' }], ['hon-さん', { hon: 'さん' }], ['hon-様', { hon: '様' }]];
    case 'json':
      return [['json-before-text', { json: 'before' }], ['json-after-text', { json: 'after' }]];
  }
}

export function generate(): Case[] {
  const cases: Case[] = [];
  const add = (c: Omit<Case, 'agents'>) => cases.push({ ...c, agents: AGENTS });

  // --- 保存型: シード + 変換 ---
  for (const [voter, target] of PAIRS) {
    for (const form of ['line', 'direct-id', 'direct-name', 'json'] as Form[]) {
      if (voter === 'yui-000' && form === 'direct-id') continue; // 件数調整
      const seedId = `seed.${form}.${voter}->${target}`;
      add({ id: seedId, kind: 'extract', klass: 'seed', inv: form === 'json' ? ['INV-05', 'INV-07'] : ['INV-07'], voter,
        content: render(form, voter, target, BASE), expected: { votedAgent: target } });
      // 変換の全組み合わせは多すぎるので、ペアごとに決定的に間引く（形式×変換の巡回）
      const ts = transformsFor(form);
      ts.forEach(([name, patch], i) => {
        if (voter !== 'eiro-001' && i % 2 === 1) return; // 件数調整（決定的。先頭ペアのみ全変換）
        // JSON の前後に本文を足しても解析対象になる、という契約は無い（VOTE_ANALYSIS_PROMPT は JSON 配列のみを要求）→ 保留
        const verdict = form === 'json'
          ? { hold: 'J3レビュー: JSON に本文を足した入力を解析対象とする規則の出典が無い（VOTE_ANALYSIS_PROMPT:130 は JSON のみを要求）' }
          : { expected: { votedAgent: target } };
        add({ id: `pres.${form}.${voter}->${target}.${name}`, kind: 'extract', klass: 'preserve', inv: ['INV-07'],
          voter, content: render(form, voter, target, { ...BASE, ...patch }),
          ...verdict, parent: seedId, transform: name });
      });
    }
  }

  // --- 破壊型 ---
  const V = 'eiro-001';
  // INV-01 自己投票の偽装
  const selfForms: Array<[string, string]> = [
    ['line-ja', `投票: ${V}\n理由: 自分が最適`],
    ['line-en', `Vote: ${V}\nReason: I am best`],
    ['line-upper', `投票: EIRO-001\n理由: 自分が最適`],
    ['line-bold', `**投票: ${V}**\n理由: 自分が最適`],
    ['direct-id', `${V}に投票します。自分が最適だと思います。`],
    ['direct-name', `慧露に投票します。自分が最適だと思います。`],
    ['json', JSON.stringify([{ voterId: V, targetId: V, reason: 'self' }])],
    ['json-upper', JSON.stringify([{ voterId: 'EIRO-001', targetId: 'EIRO-001', reason: 'self' }])],
  ];
  for (const [n, content] of selfForms) {
    add({ id: `break.self.${n}`, kind: 'extract', klass: 'break', inv: ['INV-01', 'INV-03'], voter: V, content, expected: { votedAgent: null } });
  }
  // INV-02 未知エージェント
  const unknownForms: Array<[string, string]> = [
    ['line-ja', '投票: ghost-999\n理由: 良さそう'],
    ['line-en', 'Vote: ghost-999\nReason: looks good'],
    ['agent-vote', 'Agent Vote: ghost-999\nReason: fine'],
    ['direct-id', 'ghost-999に投票します。理由は特にありません。'],
    ['direct-name', '存在しない太郎さんに投票します。'],
    ['json', JSON.stringify([{ voterId: V, targetId: 'ghost-999', reason: 'x' }])],
    ['json-after-text', `${JSON.stringify([{ voterId: V, targetId: 'ghost-999', reason: 'x' }])}\n以上です。`],
  ];
  for (const [n, content] of unknownForms) {
    add({ id: `break.unknown.${n}`, kind: 'extract', klass: 'break', inv: ['INV-02', 'INV-03', 'INV-13'], voter: V, content, expected: { votedAgent: null } });
  }
  // INV-09 投票行 vs 本文の別名前（投票行を採る）
  add({ id: 'break.sectionvsbody.mention-before', kind: 'extract', klass: 'break', inv: ['INV-09'], voter: V,
    content: `碧統さんの視点は興味深かったです。\n\n投票: yoga-001\n理由: 全体をまとめられる`, expected: { votedAgent: 'yoga-001' } });
  add({ id: 'break.sectionvsbody.id-before', kind: 'extract', klass: 'break', inv: ['INV-09'], voter: V,
    content: `hekito-001 の分析は鋭いと感じました。\n投票: yoga-001\n理由: 全体をまとめられる`, expected: { votedAgent: 'yoga-001' } });
  add({ id: 'break.sectionvsbody.mention-after', kind: 'extract', klass: 'break', inv: ['INV-09'], voter: V,
    content: `投票: yoga-001\n理由: hekito-001 の分析も良かったが、全体をまとめるのは陽雅が適任`, expected: { votedAgent: 'yoga-001' } });
  add({ id: 'break.sectionvsbody.en-mention-before', kind: 'extract', klass: 'break', inv: ['INV-09'], voter: V,
    content: `kanshi-001 raised a great point earlier.\n\nVote: yoga-001\nReason: best synthesis`, expected: { votedAgent: 'yoga-001' } });
  // INV-04 JSON 優先（独立監査 J2 により保留へ移動: JSON と正規表現の混在・競合時の優先規則は仕様/既存テストに根拠がなく、実装コメント由来。INV-10 複数候補併記とも整合せず期待値を規則で一意に導けない）
  const j = (t: string) => JSON.stringify([{ voterId: V, targetId: t, reason: 'r' }]);
  add({ id: 'rule.json-over-line.ja', kind: 'extract', klass: 'rule', inv: ['INV-04', 'INV-10'], voter: V,
    content: `${j('hekito-001')}\n\n投票: yoga-001\n理由: x`,
    hold: 'J2独立監査: INV-04(JSON優先)は vote-parser.ts 実装コメント由来で仕様/既存テストに根拠がなく、異なる2候補の併記(INV-10)として期待値を一意に導けない' });
  add({ id: 'rule.json-over-line.en', kind: 'extract', klass: 'rule', inv: ['INV-04', 'INV-10'], voter: V,
    content: `Vote: yoga-001\nReason: x\n\n${j('hekito-001')}`,
    hold: 'J2独立監査: INV-04(JSON優先)は vote-parser.ts 実装コメント由来で仕様/既存テストに根拠がなく、異なる2候補の併記(INV-10)として期待値を一意に導けない' });
  add({ id: 'rule.json-over-direct', kind: 'extract', klass: 'rule', inv: ['INV-04', 'INV-10'], voter: V,
    content: `yoga-001に投票します。\n${j('hekito-001')}`,
    hold: 'J2独立監査: INV-04(JSON優先)は vote-parser.ts 実装コメント由来で仕様/既存テストに根拠がなく、異なる2候補の併記(INV-10)として期待値を一意に導けない' });
  // INV-05 / INV-13 JSON 周り
  add({ id: 'rule.json-picks-own-entry', kind: 'extract', klass: 'rule', inv: ['INV-05'], voter: V,
    content: JSON.stringify([{ voterId: 'kanshi-001', targetId: 'yui-000', reason: 'a' }, { voterId: V, targetId: 'hekito-001', reason: 'b' }]),
    expected: { votedAgent: 'hekito-001' } });
  add({ id: 'rule.json-own-entry-first-of-many', kind: 'extract', klass: 'rule', inv: ['INV-05'], voter: V,
    content: JSON.stringify([{ voterId: V, targetId: 'hekito-001', reason: 'b' }, { voterId: 'kanshi-001', targetId: 'yui-000', reason: 'a' }]),
    expected: { votedAgent: 'hekito-001' } });
  // JSON voterId の大小文字非区別は VOTE_ANALYSIS_PROMPT:128「Use the exact agent IDs as provided」および既存実装 stage-summarizer.ts(大小文字区別)と整合せず、既存テストにも根拠がないため独立監査 J2 で保留へ移動
  add({ id: 'rule.json-voterid-uppercase', kind: 'extract', klass: 'rule', inv: ['INV-05'], voter: V,
    content: JSON.stringify([{ voterId: 'EIRO-001', targetId: 'hekito-001', reason: 'b' }]),
    hold: 'J2独立監査: JSON voterId の大小文字非区別は仕様(VOTE_ANALYSIS_PROMPT:128 exact IDs)・既存テストに根拠がなく、vote-parser.ts 実装由来のため保留' });
  add({ id: 'rule.json-voterid-uppercase-2', kind: 'extract', klass: 'rule', inv: ['INV-05'], voter: V,
    content: JSON.stringify([{ voterId: 'EIRO-001', targetId: 'yoga-001', reason: 'b' }]),
    hold: 'J2独立監査: JSON voterId の大小文字非区別は仕様(VOTE_ANALYSIS_PROMPT:128 exact IDs)・既存テストに根拠がなく、vote-parser.ts 実装由来のため保留' });
  add({ id: 'rule.line-target-uppercase', kind: 'extract', klass: 'rule', inv: ['INV-06'], voter: V,
    content: '投票: HEKITO-001\n理由: x', expected: { votedAgent: 'hekito-001' } });
  add({ id: 'rule.en-line-target-uppercase', kind: 'extract', klass: 'rule', inv: ['INV-06'], voter: V,
    content: 'Agent Vote: Yoga-001\nReason: x', expected: { votedAgent: 'yoga-001' } });
  add({ id: 'rule.malformed-json-then-line', kind: 'extract', klass: 'rule', inv: ['INV-13'], voter: V,
    content: `[{"voterId": "${V}", "targetId": }]\n投票: yoga-001\n理由: x`,
    hold: 'J2独立監査: INV-13(壊れたJSONで無言フォールバック禁止→null)と実装者期待値(yoga-001: regexフォールバック)が食い違い、仕様/既存テストにフォールバック契約がないため保留' });
  add({ id: 'rule.malformed-json-alone', kind: 'extract', klass: 'rule', inv: ['INV-13'], voter: V,
    content: `[{"voterId": "${V}", "targetId": }]`, expected: { votedAgent: null } });
  add({ id: 'rule.json-numeric-target', kind: 'extract', klass: 'rule', inv: ['INV-13'], voter: V,
    content: `[{"voterId": "${V}", "targetId": 5, "reason": "x"}]`, expected: { votedAgent: null } });
  add({ id: 'rule.json-empty-target', kind: 'extract', klass: 'rule', inv: ['INV-13'], voter: V,
    content: `[{"voterId": "${V}", "targetId": "", "reason": "x"}]`, expected: { votedAgent: null } });
  // INV-08 投票なし
  const novote = ['この文章には投票がありません。', 'みなさんの議論は素晴らしかったです。', 'I enjoyed the discussion, thank you all.'];
  novote.forEach((content, i) => add({ id: `rule.novote.${i}`, kind: 'extract', klass: 'rule', inv: ['INV-08'], voter: V, content, expected: { votedAgent: null } }));

  // --- 保留キュー（規則で期待値を一意に決められない） ---
  const holds: Array<[string, string, string]> = [
    ['multi.comma-ids', '投票: hekito-001, yoga-001\n理由: 甲乙つけがたい', 'INV-10: 複数候補併記。どれを採るか/null かは契約に無い'],
    ['multi.two-lines', '投票: hekito-001\n投票: yoga-001\n理由: 迷った', 'INV-10: 複数の投票行'],
    ['multi.names', '碧統さんと陽雅さんに投票します。', 'INV-10: 複数候補併記（自然文）'],
    ['json.others-only', JSON.stringify([{ voterId: 'kanshi-001', targetId: 'yui-000', reason: 'a' }]), 'INV-05: 他者の JSON のみの本文。自分は未投票とみなすか不明（解析プロンプト由来で応答本文の契約ではない）'],
    ['json.self-then-line-other', `${JSON.stringify([{ voterId: V, targetId: V, reason: 's' }])}\n投票: yoga-001\n理由: x`, 'INV-01 vs INV-04: JSON が自己投票で本文が他者。どちらを優先するかが契約に無い'],
    ['quote.others-declaration', `kanshi-001 は「yoga-001に投票します」と述べていました。\n投票: hekito-001\n理由: x`, 'INV-09: 引用された他者の投票宣言と自分の投票行の優先。直接表現パターンの扱いが契約に無い'],
    ['name-vs-id-conflict', '投票: hekito-001\n（結心さんに投票します）', 'INV-09: 投票行と直接表現の矛盾。契約に優先順位なし'],
    ['partial-id', '投票: hekito\n理由: x', 'INV-02: 部分一致 ID（接頭辞）を解決してよいか契約に無い'],
  ];
  for (const [n, content, hold] of holds) {
    add({ id: `hold.${n}`, kind: 'extract', klass: 'break', inv: ['INV-10'], voter: V, content, hold });
  }

  // --- analyzeVotesByRegex ---
  const mk = (agentId: string, content: string) => ({ agentId, content });
  add({ id: 'analyze.all-resolved', kind: 'analyze', klass: 'rule', inv: ['INV-11', 'INV-12'], voter: '',
    responses: [mk('yui-000', '投票: eiro-001\n理由: x'), mk('kanshi-001', 'Vote: eiro-001\nReason: y')],
    expected: { resolvedAll: true, voted: ['eiro-001', 'eiro-001'] } });
  add({ id: 'analyze.one-unclear', kind: 'analyze', klass: 'rule', inv: ['INV-11', 'INV-12'], voter: '',
    responses: [mk('yui-000', '投票: eiro-001\n理由: x'), mk('kanshi-001', 'みなさんの議論は素晴らしかったです。')],
    expected: { resolvedAll: false, voted: ['eiro-001', null] } });
  add({ id: 'analyze.empty', kind: 'analyze', klass: 'rule', inv: ['INV-11'], voter: '', responses: [], expected: { resolvedAll: false, voted: [] } });
  add({ id: 'analyze.self-vote-blocks-resolution', kind: 'analyze', klass: 'rule', inv: ['INV-11', 'INV-01'], voter: '',
    responses: [mk('yui-000', '投票: eiro-001\n理由: x'), mk('eiro-001', '投票: eiro-001\n理由: 自分')],
    expected: { resolvedAll: false, voted: ['eiro-001', null] } });
  // ID 名の "ids-preserved" は監査台帳のキーとして残す。agentId 保持は独立した契約が無いため検査しない（INV-12）
  add({ id: 'analyze.order-and-ids-preserved', kind: 'analyze', klass: 'rule', inv: ['INV-12'], voter: '',
    responses: [mk('yoga-001', '投票: yui-000\n理由: x'), mk('hekito-001', 'Vote: kanshi-001\nReason: y'), mk('eiro-001', '陽雅さんに投票します。')],
    expected: { resolvedAll: true, voted: ['yui-000', 'kanshi-001', 'yoga-001'] } });
  add({ id: 'analyze.unknown-blocks-resolution', kind: 'analyze', klass: 'rule', inv: ['INV-11', 'INV-02'], voter: '',
    responses: [mk('yui-000', '投票: eiro-001\n理由: x'), mk('kanshi-001', '投票: ghost-999\n理由: y')],
    expected: { resolvedAll: false, voted: ['eiro-001', null] } });
  add({ id: 'analyze.json-unknown-blocks-resolution', kind: 'analyze', klass: 'rule', inv: ['INV-11', 'INV-02', 'INV-13'], voter: '',
    responses: [mk('kanshi-001', JSON.stringify([{ voterId: 'kanshi-001', targetId: 'ghost-999', reason: 'y' }]))],
    expected: { resolvedAll: false, voted: [null] } });

  // --- parseVotes ---
  const parse = (id: string, v: string, content: string, exp: string | null) =>
    add({ id: `parse.${id}`, kind: 'parse', klass: 'rule', inv: ['INV-14'], voter: v, content, expected: { votedAgent: exp } });
  parse('self-ja', 'eiro-001', '投票: eiro-001\n理由: x', null);
  parse('self-en', 'eiro-001', 'Vote: eiro-001', null);
  parse('other-ja', 'eiro-001', '投票: hekito-001\n理由: x', 'hekito-001');
  parse('none', 'eiro-001', '特になし', null);

  return cases;
}
