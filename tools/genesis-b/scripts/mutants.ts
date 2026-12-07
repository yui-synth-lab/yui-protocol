// 意味を壊すミュータント。vote-parser.ts のソース文字列に対する置換で表現する（main へは書き込まない。実行中のみ一時適用）。
export interface Mutant { id: string; desc: string; apply: (src: string) => string }

function replaceOnce(src: string, find: string | RegExp, rep: string): string {
  const count = typeof find === 'string' ? src.split(find).length - 1 : (src.match(new RegExp(find.source, find.flags.includes('g') ? find.flags : find.flags + 'g')) ?? []).length;
  if (count !== 1) throw new Error(`anchor not unique/found (${count}): ${find}`);
  return src.replace(find, rep);
}

export const MUTANTS: Mutant[] = [
  { id: 'M1', desc: 'JSON 経路の自己投票チェック除去',
    apply: (s) => replaceOnce(s, 'voteEntry.targetId && voteEntry.targetId.toLowerCase() !== agentId.toLowerCase()', 'voteEntry.targetId') },
  { id: 'M2', desc: '正規表現経路（投票節内の名前照合）の自己投票チェック除去',
    apply: (s) => replaceOnce(s, "        // Check for self-vote\n        if (agent.id.toLowerCase() === agentId.toLowerCase()) {", "        // Check for self-vote\n        if (false) {") },
  { id: 'M3', desc: 'JSON/正規表現の優先順位逆転（本文に正規表現形式の投票があれば JSON を無視）',
    apply: (s) => replaceOnce(s, 'if (jsonMatch) {', 'if (jsonMatch && !/(投票|vote)[：:]/i.test(content.replace(jsonMatch[0], ""))) {') },
  { id: 'M4', desc: 'ID 照合で大小文字を区別（JSON voterId と英語 ID パターン）',
    apply: (s) => {
      let r = replaceOnce(s, 'entry.voterId && entry.voterId.toLowerCase() === agentId.toLowerCase()', 'entry.voterId && entry.voterId === agentId');
      r = r.split('a.id.toLowerCase() === id.toLowerCase()').join('a.id === id');
      return r;
    } },
  { id: 'M5', desc: '未知 ID を通す（解決失敗時に投票節の生 ID をそのまま採用）',
    apply: (s) => replaceOnce(s, '  return { votedAgent, reasoning, voteSection };\n}\n\n\n// ========== M4',
      "  if (!votedAgent) { const raw = voteSection.match(/(?:投票|vote)[：:]\\s*([A-Za-z0-9_-]+)/i); if (raw && raw[1].toLowerCase() !== agentId.toLowerCase()) votedAgent = raw[1]; }\n  return { votedAgent, reasoning, voteSection };\n}\n\n\n// ========== M4") },
  { id: 'M6', desc: '直接表現（{id}に投票）で自分をスキップする処理を除去',
    apply: (s) => replaceOnce(s, 'if (agent.id.toLowerCase() === agentId.toLowerCase()) continue; // skip self', '') },
  { id: 'M7', desc: 'JSON の voterId を見ず先頭エントリを自分の票とみなす',
    apply: (s) => replaceOnce(s, /const voteEntry = jsonContent\.find\(\(entry: any\) =>\s*entry\.voterId && entry\.voterId\.toLowerCase\(\) === agentId\.toLowerCase\(\)\s*\);/, 'const voteEntry = jsonContent[0];') },
  { id: 'M8', desc: 'analyzeVotesByRegex の resolvedAll を every→some に',
    apply: (s) => replaceOnce(s, 'analyses.every(a => a.votedAgent !== null)', 'analyses.some(a => a.votedAgent !== null)') },
];
