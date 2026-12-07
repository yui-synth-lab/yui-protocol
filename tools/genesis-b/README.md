# Genesis B 試作: 投票パース層の敵対的回帰テスト生成器 (Issue #12)

`src/dialogue/voting/vote-parser.ts` を**読み取り専用**で検証する試作。main の既存コードは変更しない。

- `src/invariants.ts` 不変条件カタログ（14件、各件に期待値の出どころ）
- `src/generate.ts` 入力生成器（決定的・LLM 不使用。保存型/破壊型/規則ケース/保留）。ここの期待値は候補
- `src/adoption.ts` `audit/ledger.json` 採否の判定と独立監査の台帳
- `src/harness.ts` 実行ハーネス / `src/known-defects.ts` トリアージ済みの既知欠陥
- `scripts/mutants.ts` `scripts/run-mutants.ts` `scripts/measure.ts` ミュータント比較（実行中のみ vote-parser.ts を一時書換え、必ず git checkout で復元）
- `mutant-report.json` ミュータント比較結果（計測した head・対象ファイル・基準実行・失敗テスト名を含む）

実行: `npx vitest --run tools/genesis-b` / `npx tsx tools/genesis-b/scripts/run-mutants.ts`（作業ツリーが clean な状態で）

## golden の採用条件

独立監査で一致と判定され、監査時と入力・期待値の指紋が同じケースだけを実行する。未監査、監査後の変更、食い違いは保留。
台帳を自動で更新する処理は無い。現在の台帳は J2 の判定を J4（実装系統）が転記したもので、指紋は監査対象コミット `28c27fe` の生成器から計算した。
台帳の手書き換えは技術的には防げないため、`audit/` の差分はレビューで確認する。

## 計測結果（head `6aa6961`）

- golden 82 / 保留 18（全100件）
- `tools/genesis-b`: 95 passed。リポジトリ全体: 617 passed / 2 skipped
- ミュータント 8件。比較対象は `run-mutants.ts` の `EXISTING` 7ファイル（無変異で 92 passed / 1 skipped。全テストではない）
  - 7ファイルをすり抜けた 5件（M1, M3, M4, M5, M7）のうち生成スイートが捕捉 3件（M1, M5, M7）。M3, M4 は未捕捉
  - 7ファイルで落ちた 3件（M2, M6, M8）は生成スイートも捕捉

過去の値（当時の結果）: J1（`e9b61d7`）は golden 92 / 保留 8、すり抜け 5件中 5件捕捉（M4 はケース追加後。追加前は 4/5）、全体 616 passed / 2 skipped。
J2（`28c27fe`）は golden 86 / 保留 14、全体 610 passed / 2 skipped。

## 成功基準2「golden 昇格後に期待値誤り 0件」: 未判定（達成とは扱わない）

| 昇格時点 | 後で外したケース | 根拠 |
| --- | --- | --- |
| J1 `e9b61d7`（2026-12-07、監査前に実行スイート入り） | 6件（`rule.malformed-json-then-line`, `rule.json-over-*` 3件, `rule.json-voterid-uppercase*` 2件） | J2 監査: 根拠不足または独立導出との食い違い |
| J2 監査通過 `28c27fe`（2026-12-07） | 4件（`pres.json.*.json-before-text` / `json-after-text`） | J3 レビュー: JSON に本文を足す変換の出典が無い |

いずれも期待値が誤りとは断定されておらず、確定した誤りの件数は未判定。

## 検査していないもの

- `analyzeVotesByRegex` の `agentId` 保持: 実装以外の契約が無いためアサーションを外した（`analyze.order-and-ids-preserved` は位置対応のみ検査）
- JSON と他の投票表現の優先順位（INV-04）、JSON の ID の大小文字: 保留
