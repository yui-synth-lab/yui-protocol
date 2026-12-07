// 現行コード（main bcc1ac6 相当）で期待値と食い違う golden ケース。
// 期待値側が正しいと判断したもの（コードの欠陥）を、トリアージ根拠つきで固定する。
// このリストと実際の失敗集合が一致することをテストで要求する（新規の失敗＝回帰/ミュータントとして検出）。
export const KNOWN_DEFECTS: Record<string, string> = {
  'break.unknown.json': 'JSON 経路は targetId を agents に照合せず返す（INV-02 違反）。期待値は仕様由来で確度: 高',
  'break.unknown.json-after-text': '同上（JSON の位置違い）。確度: 高',
  'analyze.json-unknown-blocks-resolution': '同上が resolvedAll=true まで伝播（W-118 型: 無効票が正常票扱い）。確度: 高',
  'break.sectionvsbody.mention-after': '投票行(yoga-001)の後ろの理由文に別 ID(hekito-001)があると、agents 順で先に現れる方が採用される。期待値は prompts.ts:308 の「投票行が権威」から導出。確度: 中（理由文内の他者言及をどう扱うかは仕様が明言していない）',
};
