// =============================================================
// 휴지통 서버 삭제 권한 확인(Fail-Closed) 검사.
// app/api/portfolio/snapshots/[date]/route.ts 가 쓰는 순수 함수를 그대로 검증한다.
// 실행: npm run check:portfolio-snapshot-delete-owner
// =============================================================

import assert from "node:assert/strict";
import {
  checkSnapshotOwner,
  isValidSnapshotDateId,
  parseOwnerUids,
  readBearerToken,
} from "../lib/portfolio-snapshot-owner.ts";

// 날짜 형식: 문서 이름과 같은 YYYY-MM-DD 만 허용 (경로 조작·다른 문서 삭제 방지)
assert.equal(isValidSnapshotDateId("2026-12-21"), true);
for (const bad of ["2026-12-2", "2026/12/21", "../users", "2026-12-21/x", "", null, undefined, 20261221]) {
  assert.equal(isValidSnapshotDateId(bad), false, String(bad));
}

// Bearer 토큰 읽기
assert.equal(readBearerToken("Bearer abc.def.ghi"), "abc.def.ghi");
assert.equal(readBearerToken("bearer   tok "), "tok");
assert.equal(readBearerToken("Basic abc"), null);
assert.equal(readBearerToken("Bearer"), null);
assert.equal(readBearerToken("Bearer a b"), null);
assert.equal(readBearerToken(null), null);

// 소유자 목록
assert.deepEqual(parseOwnerUids(" uidA , ,uidB "), ["uidA", "uidB"]);
assert.deepEqual(parseOwnerUids(undefined), []);

// 환경변수가 비어 있으면 누구도 못 지운다
assert.deepEqual(checkSnapshotOwner("uidA", undefined), { ok: false, code: "owner-not-configured" });
assert.deepEqual(checkSnapshotOwner("uidA", " , "), { ok: false, code: "owner-not-configured" });
// 목록에 있는 uid 만 허용
assert.deepEqual(checkSnapshotOwner("uidA", "uidA,uidB"), { ok: true });
assert.deepEqual(checkSnapshotOwner("uidC", "uidA,uidB"), { ok: false, code: "not-owner" });
assert.deepEqual(checkSnapshotOwner("", "uidA"), { ok: false, code: "not-owner" });
assert.deepEqual(checkSnapshotOwner(null, "uidA"), { ok: false, code: "not-owner" });
// 부분 일치는 허용하지 않는다
assert.deepEqual(checkSnapshotOwner("uid", "uidA"), { ok: false, code: "not-owner" });

console.log("check-portfolio-snapshot-delete-owner: all checks passed");
