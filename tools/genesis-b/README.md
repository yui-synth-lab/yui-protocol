# Genesis B 試作: 投票パース層の敵対的回帰テスト生成器 (Issue #12)

`src/dialogue/voting/vote-parser.ts` を**読み取り専用**で検証する試作。main の既存コードは変更しない。

- `src/invariants.ts` 不変条件カタログ（14件、各件に期待値の出どころ）
- `src/generate.ts` 入力生成器（決定的・LLM 不使用。保存型/破壊型/規則ケース/保留）
- `src/harness.ts` 実行ハーネス / `src/known-defects.ts` トリアージ済みの既知欠陥
- `scripts/mutants.ts` `scripts/run-mutants.ts` ミュータント比較（実行中のみ vote-parser.ts を一時書換え、必ず git checkout で復元）
- `mutant-report.json` 直近のミュータント比較結果

実行: `npx vitest --run tools/genesis-b` / `npx tsx tools/genesis-b/scripts/run-mutants.ts`（作業ツリーが clean な状態で）
