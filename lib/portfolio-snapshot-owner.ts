// =============================================================
// 스냅샷 삭제 권한 확인용 순수 함수 (서버 route 에서 사용).
//
// portfolio_snapshots/{YYYY-MM-DD} 는 Firestore 규칙상 클라이언트가 쓸 수 없어서
// 서버(Admin SDK)가 대신 지운다. 서버 API 는 누구나 호출할 수 있으므로
//   1) Authorization: Bearer <Firebase ID 토큰> 을 검증하고
//   2) 그 uid 가 환경변수 PORTFOLIO_OWNER_UIDS(쉼표 구분) 에 있을 때만 지운다.
// 환경변수가 비어 있으면 아무도 지울 수 없다(Fail-Closed).
//
// 이 파일은 import 가 없어야 한다(node --experimental-strip-types 로 바로 테스트).
// =============================================================

const SNAPSHOT_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidSnapshotDateId(value: unknown): value is string {
  return typeof value === "string" && SNAPSHOT_DATE_PATTERN.test(value);
}

/** "Bearer <token>" 헤더에서 토큰만 꺼낸다. 형식이 다르면 null. */
export function readBearerToken(header: string | null | undefined): string | null {
  if (typeof header !== "string") return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header.trim());
  return match ? match[1] : null;
}

/** PORTFOLIO_OWNER_UIDS 값을 uid 목록으로 바꾼다(쉼표 구분, 공백·빈 항목 무시). */
export function parseOwnerUids(raw: string | null | undefined): string[] {
  if (typeof raw !== "string") return [];
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

export type SnapshotOwnerCheck =
  | { ok: true }
  | { ok: false; code: "owner-not-configured" | "not-owner" };

/** 검증된 uid 가 삭제 권한이 있는지. 목록이 비어 있으면 항상 거절한다. */
export function checkSnapshotOwner(
  uid: string | null | undefined,
  rawOwnerUids: string | null | undefined,
): SnapshotOwnerCheck {
  const owners = parseOwnerUids(rawOwnerUids);
  if (owners.length === 0) return { ok: false, code: "owner-not-configured" };
  if (typeof uid !== "string" || uid === "" || !owners.includes(uid)) {
    return { ok: false, code: "not-owner" };
  }
  return { ok: true };
}
