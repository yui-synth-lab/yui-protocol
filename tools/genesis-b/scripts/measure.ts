// vitest の1回の実行を「通過 / テスト失敗 / 計測失敗」に分類する。計測失敗は捕捉に数えない。
export interface Run { status: number | null; signal: string | null; error?: Error; report: string | null }
export type Outcome =
  | { kind: 'pass'; passed: number; skipped: number }
  | { kind: 'fail'; passed: number; skipped: number; failedTests: string[] }
  | { kind: 'error'; reason: string };

export function classify(run: Run): Outcome {
  const error = (reason: string): Outcome => ({ kind: 'error', reason });
  if (run.error) return error(`起動失敗: ${run.error.message}`);
  if (run.signal || run.status === null) return error(`シグナル終了: ${run.signal}`);
  if (run.status !== 0 && run.status !== 1) return error(`想定外の終了値: ${run.status}`);
  if (run.report === null) return error('結果ファイルが書かれていない');
  let r: any;
  try { r = JSON.parse(run.report); } catch { return error('結果ファイルが壊れている'); }
  const failedTests: string[] = [];
  for (const f of r.testResults ?? []) {
    const failed = (f.assertionResults ?? []).filter((a: any) => a.status === 'failed');
    // ファイルが失敗しているのに失敗テストが無い = 読み込み/変換エラーなど
    if (f.status === 'failed' && failed.length === 0) return error(`テスト実行前の失敗: ${f.name}`);
    for (const a of failed) failedTests.push(a.fullName);
  }
  const counts = { passed: r.numPassedTests as number, skipped: r.numPendingTests as number };
  if (run.status === 0 && failedTests.length === 0 && counts.passed > 0) return { kind: 'pass', ...counts };
  if (run.status === 1 && failedTests.length > 0) return { kind: 'fail', ...counts, failedTests };
  return error(`終了値 ${run.status} と失敗テスト ${failedTests.length} 件が整合しない`);
}
