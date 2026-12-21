// =============================================================
// 같은 날짜 스냅샷 정리 — "같은 날짜에 기록이 여러 건이면 가장 최근에 만든 1건만".
//
// 등록된 스냅샷 히스토리는 여러 소스를 합친다.
//   1) 직접 등록한 스냅샷 (localStorage / users/{uid}/portfolioSnapshots)
//   2) 최신화로 쌓인 portfolio_snapshots/{YYYY-MM-DD} 전체
//   3) 현재 활성 최신 스냅샷(오버레이)
// 같은 snapshotDate 가 여러 소스에 있을 때, createdAt(파이프라인은 generated_at)이
// 가장 늦은 1건만 남긴다. createdAt 이 없거나 같으면 배열에서 뒤에 온 항목이 이긴다
// (호출부는 우선순위가 높은 소스를 뒤에 둔다).
//
// 화면 표시용 정리일 뿐이며 어떤 저장소의 문서도 지우지 않는다.
// 이 파일은 타입 외 import 가 없어야 한다(node --experimental-strip-types 로 바로 테스트).
// =============================================================

import type { PortfolioSnapshot } from "./portfolio-types";

function createdAtMs(snapshot: PortfolioSnapshot): number {
  const parsed = typeof snapshot.createdAt === "string" ? Date.parse(snapshot.createdAt) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY;
}

/**
 * snapshotDate 별로 가장 최근에 생성된 스냅샷 1건만 남겨 날짜 오름차순으로 반환한다.
 * snapshotDate 가 비어 있는 항목은 버린다.
 */
export function keepLatestPerSnapshotDate(
  snapshots: ReadonlyArray<PortfolioSnapshot | null | undefined>,
): PortfolioSnapshot[] {
  const byDate = new Map<string, PortfolioSnapshot>();
  for (const snapshot of snapshots) {
    if (!snapshot || typeof snapshot.snapshotDate !== "string" || snapshot.snapshotDate === "") continue;
    const previous = byDate.get(snapshot.snapshotDate);
    if (!previous || createdAtMs(snapshot) >= createdAtMs(previous)) {
      byDate.set(snapshot.snapshotDate, snapshot);
    }
  }
  return Array.from(byDate.values()).sort((a, b) =>
    a.snapshotDate < b.snapshotDate ? -1 : a.snapshotDate > b.snapshotDate ? 1 : 0,
  );
}
