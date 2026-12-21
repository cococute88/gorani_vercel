// =============================================================
// DELETE /api/portfolio/snapshots/{YYYY-MM-DD}
//
// 포트폴리오 매니저의 휴지통이 최신화 기록 portfolio_snapshots/{날짜} 를 영구 삭제한다.
// Firestore 규칙상 브라우저는 이 컬렉션에 쓸 수 없어서 서버(Admin SDK)가 지운다.
//
// 권한 (Fail-Closed):
//   - Authorization: Bearer <Firebase ID 토큰> 필수, Admin Auth 로 검증
//   - 토큰의 uid 가 PORTFOLIO_OWNER_UIDS(쉼표 구분)에 있어야 함
//   - PORTFOLIO_OWNER_UIDS 가 비어 있으면 누구도 지울 수 없음
// 응답은 항상 JSON 이며 인증값·문서 내용은 담지 않는다.
// =============================================================

import { NextResponse } from "next/server";

import {
  deletePortfolioSnapshotDocument,
  getAdminAuth,
  classifyAdminError,
  logOriginalError,
} from "@/lib/firestore";
import {
  checkSnapshotOwner,
  isValidSnapshotDateId,
  readBearerToken,
} from "@/lib/portfolio-snapshot-owner";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type DeleteResponse =
  | { ok: true; snapshotDate: string; existed: boolean }
  | { ok: false; code: string };

function fail(status: number, code: string): NextResponse<DeleteResponse> {
  return NextResponse.json({ ok: false, code }, { status });
}

export async function DELETE(
  request: Request,
  { params }: { params: { date: string } },
): Promise<NextResponse<DeleteResponse>> {
  const snapshotDate = params?.date;
  if (!isValidSnapshotDateId(snapshotDate)) return fail(400, "invalid-date");

  const token = readBearerToken(request.headers.get("authorization"));
  if (!token) return fail(401, "missing-token");

  let uid: string;
  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    uid = decoded.uid;
  } catch {
    return fail(401, "invalid-token");
  }

  const owner = checkSnapshotOwner(uid, process.env.PORTFOLIO_OWNER_UIDS);
  if (!owner.ok) return fail(403, owner.code);

  try {
    const { existed } = await deletePortfolioSnapshotDocument(snapshotDate);
    return NextResponse.json({ ok: true, snapshotDate, existed });
  } catch (error) {
    logOriginalError("snapshots-delete", error);
    const classified = classifyAdminError(error, "firestore-query-failed");
    return fail(500, classified.code);
  }
}
