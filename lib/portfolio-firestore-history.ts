"use client";

// =============================================================
// 최신화로 쌓인 스냅샷 전체(portfolio_snapshots/{YYYY-MM-DD})를 읽어 두는 클라이언트 store.
//
//   /api/portfolio/snapshots  ->  this store  ->  PortfolioPage 의 등록된 스냅샷 히스토리
//
// 이전에는 히스토리가 최신 문서 1건(/api/portfolio/latest-snapshot)만 붙여 보여줘서,
// 최신 문서가 빠지면(오류·숨김·삭제) 그 이전 최신화 기록이 모두 안 보였다.
// 이 store 는 읽기 전용이며 localStorage·Firestore 어디에도 쓰지 않는다.
// 읽기 실패 시에는 이미 가진 목록을 그대로 유지한다(화면이 비지 않게).
// =============================================================

import { useEffect, useSyncExternalStore } from "react";
import type { PortfolioSnapshot } from "./portfolio-types";
import { getSnapshots } from "./portfolio-store";
import { mergePortfolioSnapshotMetadata } from "./portfolio-snapshot-metadata";
import { firebaseAuth } from "./firebase/client";

const ENDPOINT = "/api/portfolio/snapshots";
const EMPTY: PortfolioSnapshot[] = [];

type SnapshotsResponse =
  | { source: "firestore"; snapshots: PortfolioSnapshot[] }
  | { source: "empty"; snapshots: [] }
  | { source: "error"; snapshots: []; code?: string };

let historySnapshots: PortfolioSnapshot[] = EMPTY;
let loadedOnce = false;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

/**
 * 최신화 기록 전체를 다시 읽는다. 동시에 여러 번 불려도 요청은 1개만 나간다.
 * 성공("firestore"/"empty") 시에만 store 를 바꾸고, 실패 시 기존 목록을 유지한다.
 */
export function refreshPortfolioFirestoreHistory(): Promise<void> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const res = await fetch(ENDPOINT, { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as SnapshotsResponse;
      if (body.source === "firestore" && Array.isArray(body.snapshots)) {
        // 최신 스냅샷 오버레이와 같은 방식으로 티커/계좌 메타데이터를 보강한다.
        const known = getSnapshots();
        historySnapshots = body.snapshots.map((snapshot) => mergePortfolioSnapshotMetadata(snapshot, known));
        loadedOnce = true;
        emit();
        return;
      }
      if (body.source === "empty") {
        historySnapshots = EMPTY;
        loadedOnce = true;
        emit();
      }
      // "error": 기존 목록 유지
    } catch {
      // 네트워크/파싱 실패: 기존 목록 유지
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/**
 * 최신화로 쌓인 스냅샷 전체를 구독한다(날짜 순서는 서버 응답 그대로 = 오래된 순).
 * 페이지 진입 시 아직 읽은 적이 없으면 한 번 읽는다.
 */
export function usePortfolioFirestoreHistory(): PortfolioSnapshot[] {
  useEffect(() => {
    if (!loadedOnce) void refreshPortfolioFirestoreHistory();
  }, []);
  return useSyncExternalStore(
    subscribe,
    () => historySnapshots,
    () => EMPTY,
  );
}

export type FirestoreSnapshotDeleteResult =
  | { ok: true; existed: boolean }
  | { ok: false; code: string };

/**
 * 휴지통: 최신화 기록 portfolio_snapshots/{날짜} 를 서버에서 영구 삭제한다.
 * 로그인한 사용자의 ID 토큰을 붙여 보내고, 서버가 소유자 uid 를 확인한 뒤 지운다.
 * 성공하면 히스토리 store 에서도 그 날짜를 바로 뺀다. 실패하면 아무것도 바꾸지 않는다.
 */
export async function deleteFirestorePortfolioSnapshot(snapshotDate: string): Promise<FirestoreSnapshotDeleteResult> {
  const currentUser = firebaseAuth?.currentUser ?? null;
  if (!currentUser) return { ok: false, code: "not-signed-in" };
  let token: string;
  try {
    token = await currentUser.getIdToken();
  } catch {
    return { ok: false, code: "token-failed" };
  }
  try {
    const res = await fetch(`/api/portfolio/snapshots/${encodeURIComponent(snapshotDate)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const body = (await res.json().catch(() => null)) as
      | { ok: true; existed: boolean }
      | { ok: false; code?: string }
      | null;
    if (!body || body.ok !== true) {
      return { ok: false, code: (body && "code" in body && body.code) || `http-${res.status}` };
    }
    const before = historySnapshots;
    historySnapshots = before.filter((snapshot) => snapshot.snapshotDate !== snapshotDate);
    if (historySnapshots.length !== before.length) emit();
    return { ok: true, existed: body.existed };
  } catch {
    return { ok: false, code: "network-error" };
  }
}

