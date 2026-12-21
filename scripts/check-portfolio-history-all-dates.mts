// =============================================================
// 등록된 스냅샷 히스토리 — 모든 날짜 표시 + 같은 날짜는 최신 1건만.
//
// PortfolioPage 의 allSourceSnapshots / mergedSnapshots 와 같은 순서로 소스를 합쳐 검증한다.
//   직접 등록분(localStorage) + 최신화 기록 전체(portfolio_snapshots) + 활성 최신 스냅샷
//   -> keepLatestPerSnapshotDate -> 삭제·숨김 날짜 제외 -> 날짜 내림차순
//
// 실행: npm run check:portfolio-history-all-dates
//   (또는 node --experimental-strip-types scripts/check-portfolio-history-all-dates.mts)
// =============================================================

import assert from "node:assert/strict";
import { keepLatestPerSnapshotDate } from "../lib/portfolio-snapshot-dedupe.ts";
import type { PortfolioSnapshot } from "../lib/portfolio-types.ts";

function snap(snapshotDate: string, createdAt: string | undefined, id: string, totalAssetKRW = 1): PortfolioSnapshot {
  return {
    id,
    snapshotDate,
    sourceFileName: `${id}.xlsx`,
    totalAssetKRW,
    totalDebtKRW: 0,
    netAssetKRW: totalAssetKRW,
    investmentPrincipalKRW: 0,
    investmentValueKRW: 0,
    returnAmountKRW: 0,
    returnPct: 0,
    holdings: [],
    financeAssets: [],
    createdAt: createdAt as string,
  } as unknown as PortfolioSnapshot;
}

function historyRows(
  local: PortfolioSnapshot[],
  pipelineHistory: PortfolioSnapshot[],
  overlay: PortfolioSnapshot | null,
  excluded: Set<string>,
): string[] {
  const all = keepLatestPerSnapshotDate([...local, ...pipelineHistory, ...(overlay ? [overlay] : [])]);
  return all
    .filter((s) => !excluded.has(s.snapshotDate))
    .sort((a, b) => (a.snapshotDate < b.snapshotDate ? 1 : -1))
    .map((s) => `${s.snapshotDate}:${s.id}`);
}

// 실제 상황 재현: 직접 등록 6월 4건 + 최신화 기록 8월~12월.
const local = ["2026-06-12", "2026-06-15", "2026-06-16", "2026-06-19"].map((d) =>
  snap(d, `${d}T09:00:00.000Z`, `snap-${d}`),
);
const pipelineDates = ["2026-08-06", "2026-08-09", "2026-08-14", "2026-09-02", "2026-09-28", "2026-10-18", "2026-11-29", "2026-12-21"];
const pipeline = pipelineDates.map((d) => snap(d, `${d}T06:00:00.000Z`, d));

// 1) 최신 문서(12-21)가 오버레이로 안 올라와도(오류·삭제) 이전 최신화 기록은 모두 보인다.
{
  const rows = historyRows(local, pipeline.filter((s) => s.snapshotDate !== "2026-12-21"), null, new Set());
  assert.deepEqual(
    rows.map((r) => r.split(":")[0]),
    ["2026-11-29", "2026-10-18", "2026-09-28", "2026-09-02", "2026-08-14", "2026-08-09", "2026-08-06", "2026-06-19", "2026-06-16", "2026-06-15", "2026-06-12"],
  );
}

// 2) 숨긴 날짜·삭제한 날짜만 빠진다.
{
  const rows = historyRows(local, pipeline, pipeline[pipeline.length - 1], new Set(["2026-09-02", "2026-06-15"]));
  assert.equal(rows.length, 12 - 2);
  assert.ok(!rows.some((r) => r.startsWith("2026-09-02") || r.startsWith("2026-06-15")));
  assert.equal(rows[0], "2026-12-21:2026-12-21");
}

// 3) 같은 날짜 2건(14시·15시 생성)은 더 늦게 만든 1건만 남는다 — 소스 순서와 무관.
{
  const at14 = snap("2026-12-21", "2026-12-21T05:00:00.000Z", "registered-14h", 100);
  const at15 = snap("2026-12-21", "2026-12-21T06:00:00.000Z", "pipeline-15h", 200);
  assert.deepEqual(historyRows([at14], [at15], null, new Set()), ["2026-12-21:pipeline-15h"]);
  assert.deepEqual(historyRows([at15], [at14], null, new Set()), ["2026-12-21:pipeline-15h"]);
  // 시각 표기가 달라도(+09:00) 실제 시각으로 비교한다: 15:30 KST(=06:30Z)가 06:00Z 보다 늦다.
  const kst = snap("2026-12-21", "2026-12-21T15:30:00+09:00", "registered-1530kst", 300);
  assert.deepEqual(historyRows([kst], [at15], null, new Set()), ["2026-12-21:registered-1530kst"]);
}

// 4) 시각이 같으면 뒤 소스(활성 최신 스냅샷)가 이긴다. 시각이 없는 쪽은 진다.
{
  const historyCopy = snap("2026-11-29", "2026-11-29T06:00:00.000Z", "history-copy");
  const overlay = snap("2026-11-29", "2026-11-29T06:00:00.000Z", "overlay");
  assert.deepEqual(historyRows([], [historyCopy], overlay, new Set()), ["2026-11-29:overlay"]);
  const noTime = snap("2026-11-29", undefined, "no-time");
  assert.deepEqual(historyRows([], [historyCopy], noTime, new Set()), ["2026-11-29:history-copy"]);
}

// 5) 날짜가 비어 있는 항목·null 은 버린다.
{
  const out = keepLatestPerSnapshotDate([null, undefined, snap("", "2026-01-01T00:00:00Z", "blank"), snap("2026-01-02", undefined, "ok")]);
  assert.deepEqual(out.map((s) => s.id), ["ok"]);
}

console.log("check-portfolio-history-all-dates: all checks passed");
