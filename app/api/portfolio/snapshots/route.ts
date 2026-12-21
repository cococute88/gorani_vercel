// =============================================================
// GET /api/portfolio/snapshots
//
// Server-only endpoint that returns EVERY `portfolio_snapshots/{YYYY-MM-DD}`
// document (one per 최신화 run date) mapped to the existing PortfolioSnapshot
// view model. The Portfolio manager's "등록된 스냅샷 히스토리" merges these with
// the user's own registered snapshots, so past 최신화 results stay visible
// instead of only the newest document (/api/portfolio/latest-snapshot).
//
// READ ONLY. Like latest-snapshot, this handler never throws to the client:
//   - "firestore" : documents found and mapped (a document that fails to map
//                   is skipped, never fails the whole list)
//   - "empty"     : the collection has no documents yet
//   - "error"     : config / permission / query failure -> client keeps the
//                   history it already shows
// =============================================================

import { NextResponse } from "next/server";

import {
  listPortfolioSnapshots,
  classifyAdminError,
  logOriginalError,
} from "@/lib/firestore";
import { mapPortfolioSnapshotRecordToViewModel } from "@/lib/firestore/snapshot-viewmodel";
import type { PortfolioSnapshot } from "@/lib/portfolio-types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type SnapshotsResponse =
  | { source: "firestore"; snapshots: PortfolioSnapshot[]; skipped: number }
  | { source: "empty"; snapshots: [] }
  | { source: "error"; snapshots: []; code: string };

export async function GET(): Promise<NextResponse<SnapshotsResponse>> {
  try {
    const records = await listPortfolioSnapshots();
    if (records.length === 0) {
      return NextResponse.json({ source: "empty", snapshots: [] });
    }

    const snapshots: PortfolioSnapshot[] = [];
    let skipped = 0;
    for (const record of records) {
      try {
        snapshots.push(mapPortfolioSnapshotRecordToViewModel(record));
      } catch (error) {
        skipped += 1;
        // Field names / ids only — no balances are logged.
        // eslint-disable-next-line no-console
        console.error("[portfolio:snapshots] mapping failed, document skipped", {
          documentId: record.id,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return NextResponse.json({ source: "firestore", snapshots, skipped });
  } catch (error) {
    logOriginalError("snapshots", error);
    const classified = classifyAdminError(error, "firestore-query-failed");
    // eslint-disable-next-line no-console
    console.error("[portfolio:snapshots] Firestore read failed", { code: classified.code });
    return NextResponse.json({ source: "error", snapshots: [], code: classified.code });
  }
}
