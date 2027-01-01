// Central API client: fetch with the Bearer access token; silent refresh on 401.
// Production uses the same origin through the reverse proxy. Vite proxies /api during local dev.

import type {
  AuthBody,
  CardDto,
  CardReviewDto,
  CourseDto,
  DashboardDto,
  LibraryDto,
  ListResponse,
  ProfileDto,
  SessionDto,
  TopicDto,
  UserDto,
} from "./apiTypes";
import { requestDone } from "./faultReports.ts";
import { adoptOwner, clearAll, endSession } from "./offline.ts";
import { EXPIRED, hasEnded, isExpired, markExpired } from "./sessionEnded.ts";
import { clearSimulatorSecret } from "./totp";

export type * from "./apiTypes";

export const API_BASE = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "") || "/api/v1";

let accessToken: string | null = null;
let currentUser: UserDto | null = null;
let sessionExpired = false;
// CSRF token (signed double-submit) for refresh and log-out; in localStorage to outlive a reload.
export const CSRF_STORAGE_KEY = "recall.csrf";
let csrfToken: string | null = readStoredCsrf();
// No 2FA secret stays in the browser: drop one left by an older build.
clearSimulatorSecret();

function readStoredCsrf(): string | null {
  try {
    return localStorage.getItem(CSRF_STORAGE_KEY);
  } catch {
    return null;
  }
}

function setCsrfToken(token: string | null) {
  csrfToken = token || null;
  try {
    if (csrfToken) localStorage.setItem(CSRF_STORAGE_KEY, csrfToken);
    else localStorage.removeItem(CSRF_STORAGE_KEY);
  } catch {
    /* storage blocked: memory copy still works for this tab */
  }
  if (csrfToken) markExpired(false);
}

// All tabs share one refresh cookie. Its CSRF cookie is newer than the stored token when a page was
// closed or reloaded before it could read a renewal's answer. Nothing stored means signed out,
// whatever cookies a log-out without a network left behind.
function currentCsrf(): string | null {
  const stored = readStoredCsrf();
  if (stored === null) return csrfToken;
  return cookieCsrf() ?? stored;
}

function cookieCsrf(): string | null {
  if (typeof document === "undefined") return null;
  return /(?:^|; )recall_csrf=([^;]+)/.exec(document.cookie)?.[1] ?? null;
}

export const CSRF_HEADER = "X-CSRF-Token";
export const getAccessToken = () => accessToken;
export const getCsrfToken = () => csrfToken;
let refreshInFlight: Promise<boolean> | null = null;
// Why the last refresh got no answer about the session (busy, broken or out of reach): the session
// still stands, so nothing may be asked as a visitor and nobody is told that it ended.
let unanswered: { error: unknown; at: number } | null = null;
const ASK_AGAIN_MS = 1000;
const BUSY_TRIES = 4;
// Counts log-ins and log-outs: a refresh from before one is ignored (it cannot undo a log-out).
let sessionGeneration = 0;

// React subscribes: a log-out or a dead session can also happen inside this module.
// `expired`: the session ran out; nobody logged out.
type SessionListener = (user: UserDto | null, expired?: boolean) => void;
const sessionListeners = new Set<SessionListener>();

export function onSessionChange(listener: SessionListener) {
  sessionListeners.add(listener);
  return () => sessionListeners.delete(listener);
}

function publishSession(user: UserDto | null, expired = false) {
  sessionExpired = expired;
  currentUser = user;
  for (const listener of sessionListeners) listener(user, expired);
}

// Other tabs: a rotation stores a new CSRF token; a log-out or a dead session removes it.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    // a log-out after the session had run out only takes the mark away
    const left = e.key === EXPIRED && !e.newValue && !readStoredCsrf();
    if (e.key !== CSRF_STORAGE_KEY && !left) return;
    if (e.newValue) {
      csrfToken = e.newValue;
    } else {
      if (currentUser || csrfToken) sessionGeneration += 1;
      unanswered = null;
      accessToken = null;
      csrfToken = null;
      // Also without a session of its own: a tab opened offline shows the cached library.
      publishSession(null, isExpired());
    }
  });
}

export const getCurrentUser = () => currentUser;

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "",
  ) {
    super(message);
  }
}

export async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  operationId?: string,
  retry = true,
): Promise<T> {
  const signingIn =
    path === "/auth/login" ||
    path === "/auth/register" ||
    path === "/auth/password-link/check" ||
    path === "/auth/password-link";
  if (!signingIn && method !== "GET" && (sessionExpired || hasEnded()))
    throw new ApiError(401, "Session changed. Please repeat the action.");
  if (!signingIn && !accessToken && unanswered) {
    if (Date.now() - unanswered.at > ASK_AGAIN_MS) await tryRefresh();
    if (unanswered) throw unanswered.error;
  }
  const sentGeneration = sessionGeneration;
  const sentToken = accessToken;
  const csrf = currentCsrf();
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      "Content-Type": body instanceof Blob ? body.type : "application/json",
      ...(operationId ? { "Idempotency-Key": operationId } : {}),
      ...(sentToken ? { Authorization: `Bearer ${sentToken}` } : {}),
      ...(csrf ? { [CSRF_HEADER]: csrf } : {}),
    },
    credentials: "include",
    // A deletion is often sent while the page is left, and must outlive it. It has no body, so the
    // browser's 64 KB for such requests is never reached.
    keepalive: method === "DELETE",
    body: body instanceof Blob ? body : body !== undefined ? JSON.stringify(body) : undefined,
  }).catch((error) => {
    requestDone(method, path, 0);
    // A failure from before a login/logout is not "offline" for the new session.
    if (sentGeneration !== sessionGeneration)
      throw new ApiError(401, "Session changed. Please repeat the action.");
    throw error;
  });
  requestDone(method, path, res.status);

  if (sentGeneration !== sessionGeneration) {
    throw new ApiError(401, "Session changed. Please repeat the action.");
  }

  if (res.status === 401 && retry && !signingIn && sentToken) {
    // The token rotated while we were in flight: retry with the new one (no new refresh).
    if (accessToken && accessToken !== sentToken) {
      return request<T>(method, path, body, operationId, false);
    }
    // Try one silent refresh, then replay the original request.
    const refreshed = await tryRefresh();
    if (sentGeneration !== sessionGeneration) {
      throw new ApiError(401, "Session changed. Please repeat the action.");
    }
    if (refreshed) return request<T>(method, path, body, operationId, false);
    if (unanswered) throw unanswered.error;
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let code = "";
    try {
      const errorBody = await res.json();
      if (errorBody?.errors?.length) ({ message, code } = errorBody.errors[0]);
    } catch {
      /* keep default message */
    }
    throw new ApiError(res.status, message, code);
  }

  if (res.status === 204) return undefined as T;
  const data = (await res.json()) as T;
  // The account can also change during body parsing.
  if (sentGeneration !== sessionGeneration) {
    throw new ApiError(401, "Session changed. Please repeat the action.");
  }
  return data;
}

// A refreshed cookie can belong to another account, including after expiry.
function adoptRefreshed(body: AuthBody) {
  if (currentUser?.id !== body.user.id) sessionGeneration += 1;
  unanswered = null;
  accessToken = body.accessToken;
  setCsrfToken(body.csrfToken);
  adoptOwner(body.user.id);
  publishSession(body.user);
}

// Rotations of the shared refresh cookie must not interleave across tabs (the
// loser would present a consumed token = reuse = whole session revoked).
function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  return typeof navigator !== "undefined" && navigator.locks
    ? navigator.locks.request("recall-refresh", fn)
    : fn();
}

/** The server is busy: the time it names, and a little more, because it fills up to 0.1 s late and a
 *  whole class should not come back in the same moment. */
function busyFor(res: Response) {
  const named = Number(res.headers.get("Retry-After")) || 1;
  return (Math.min(named, 10) + 0.2 + 0.8 * Math.random()) * 1000;
}

async function tryRefresh(): Promise<boolean> {
  // Share one in-flight refresh so concurrent 401s don't race the rotation.
  if (refreshInFlight) return refreshInFlight;
  const myGeneration = sessionGeneration;
  refreshInFlight = withRefreshLock(async () => {
    let otherCsrf = false;
    let busy = 0;
    while (true) {
      // Read inside the lock: the cookie may have been rotated by another tab.
      const sentCsrf = currentCsrf();
      let res: Response;
      try {
        res = await fetch(`${API_BASE}/auth/refresh`, {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(sentCsrf ? { [CSRF_HEADER]: sentCsrf } : {}),
          },
          body: JSON.stringify({}),
        });
      } catch (error) {
        // Network failure: session stays intact; report without signing out.
        if (myGeneration === sessionGeneration) unanswered = { error, at: Date.now() };
        return false;
      }
      // A refresh answering after a login/logout must never act on the new
      // session (e.g. an old refresh 401 must not clear the fresh login).
      if (myGeneration !== sessionGeneration) return false;

      // 403 with a token another tab has since replaced: retry once with the new one.
      if (res.status === 403 && !otherCsrf && currentCsrf() !== sentCsrf) {
        otherCsrf = true;
        continue;
      }
      if (res.status === 429 && ++busy < BUSY_TRIES) {
        await new Promise((resolve) => setTimeout(resolve, busyFor(res)));
        if (myGeneration !== sessionGeneration) return false;
        continue;
      }
      if (res.status === 401 || res.status === 403) {
        if (currentUser) sessionGeneration += 1;
        unanswered = null;
        accessToken = null;
        endSession();
        markExpired(true);
        setCsrfToken(null);
        publishSession(null, true);
        return false;
      }
      if (!res.ok) {
        // Transient: keep the session; the next request retries. Still busy counts as out of reach.
        const status = res.status >= 500 ? res.status : 503;
        unanswered = { error: new ApiError(status, `Request failed (${status})`), at: Date.now() };
        return false;
      }
      const body = (await res.json()) as AuthBody;
      if (myGeneration !== sessionGeneration) return false;
      adoptRefreshed(body);
      return true;
    }
  });
  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

function startSession(body: AuthBody) {
  sessionGeneration += 1;
  unanswered = null;
  accessToken = body.accessToken;
  setCsrfToken(body.csrfToken);
  adoptOwner(body.user.id);
  publishSession(body.user);
  return body.user;
}

/** Throws ApiError with code TOTP_REQUIRED when the account has 2FA and no code was sent. */
export async function login(email: string, password: string, totpCode?: string) {
  return startSession(
    await request<AuthBody>("POST", "/auth/login", {
      email,
      password,
      ...(totpCode ? { totpCode } : {}),
    }),
  );
}

export async function register(email: string, password: string, displayName: string) {
  return startSession(
    await request<AuthBody>("POST", "/auth/register", {
      email,
      password,
      displayName,
    }),
  );
}

/** Forces one rotation now; same path as the silent 401 refresh. */
export async function refreshNow() {
  return tryRefresh();
}

export function signedOutLocally() {
  sessionGeneration += 1;
  unanswered = null;
  accessToken = null;
  clearAll();
  markExpired(false);
  setCsrfToken(null);
  publishSession(null);
}

export async function logout(): Promise<boolean> {
  const bearer = accessToken;
  const outgoingCsrf = currentCsrf();
  signedOutLocally();
  // Give a running rotation up to 3 s, so the server revokes the current cookie.
  if (refreshInFlight) {
    await Promise.race([
      refreshInFlight.catch(() => false),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
  }
  let serverRevoked = false;
  try {
    // The bearer lets the server revoke its sid session even if the cookie rotated unseen.
    const csrf = outgoingCsrf;
    const res = await fetch(`${API_BASE}/auth/logout`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...(csrf ? { [CSRF_HEADER]: csrf } : {}),
      },
      body: "{}",
    });
    serverRevoked = res.ok;
  } catch {
    /* network failure: the local sign-out still stands */
  }
  return serverRevoked;
}

export async function tryResumeSession() {
  if (accessToken) return true;
  // Cookie refresh requires the matching header. Recheck storage on every resume for other tabs.
  if (!currentCsrf()) return false;
  return tryRefresh();
}

// Domain endpoints
export const api = {
  /** scope: "mine" = courses you own, "others" = every other course you may see. */
  listCourses: (page = 1, pageSize = 12, search = "", scope?: "mine" | "others") =>
    request<ListResponse<CourseDto>>(
      "GET",
      `/courses?page=${page}&pageSize=${pageSize}${search ? `&search=${encodeURIComponent(search)}` : ""}${scope ? `&scope=${scope}` : ""}`,
    ),

  getCourse: (id: number) => request<CourseDto>("GET", `/courses/${id}`),
  /** Everything the caller may read, in one read model (see the server's Library folder). */
  library: () => request<LibraryDto>("GET", "/library"),
  /** Stores a WebP picture once per content hash; returns its card reference "media/<id>.webp". */
  uploadMedia: (blob: Blob) => request<{ src: string }>("POST", "/media", blob),
  createCourse: (body: {
    title: string;
    description?: string;
    visibility?: string;
    icon?: string;
  }) => request<CourseDto>("POST", "/courses", body),
  updateCourse: (
    id: number,
    body: Partial<{
      title: string;
      description: string;
      visibility: string;
      icon: string;
      promoted: boolean; // administrators only
    }>,
  ) => request<CourseDto>("PATCH", `/courses/${id}`, body),
  deleteCourse: (id: number) => request<void>("DELETE", `/courses/${id}`),
  copyCourse: (id: number) => request<CourseDto>("POST", `/courses/${id}/copy`),
  getTopic: (id: number) => request<TopicDto>("GET", `/topics/${id}`),
  createTopic: (courseId: number, body: { title: string; summary?: string }) =>
    request<TopicDto>("POST", `/courses/${courseId}/topics`, body),
  updateTopic: (id: number, body: Partial<{ title: string; summary: string; position: number }>) =>
    request<TopicDto>("PATCH", `/topics/${id}`, body),
  deleteTopic: (id: number) => request<void>("DELETE", `/topics/${id}`),

  listCards: async (courseId: number, topicId: number): Promise<ListResponse<CardDto>> => {
    // Hierarchical endpoint: /courses/{cid}/topics/{tid}/cards.
    // Fetch every page so the grid is never silently truncated at 100 rows.
    const path = `/courses/${courseId}/topics/${topicId}/cards`;
    const first = await request<ListResponse<CardDto>>("GET", `${path}?page=1&pageSize=100`);
    const all = [...first.data];
    for (let p = 2; p <= first.meta.totalPages; p++) {
      const next = await request<ListResponse<CardDto>>("GET", `${path}?page=${p}&pageSize=100`);
      all.push(...next.data);
    }
    return { ...first, data: all };
  },
  getCard: (id: number) => request<CardDto>("GET", `/cards/${id}`),
  createCard: (
    topicId: number,
    body: { question: string; answer: string; hint?: string; difficulty?: number; tags?: string },
  ) => request<CardDto>("POST", `/topics/${topicId}/cards`, body),
  updateCard: (
    id: number,
    body: Partial<Pick<CardDto, "question" | "answer" | "hint" | "difficulty" | "tags">> & {
      topicId?: number;
      fromTopicId?: number;
    },
  ) => request<CardDto>("PATCH", `/cards/${id}`, body),
  deleteCard: (id: number) => request<void>("DELETE", `/cards/${id}`),
  importCards: (
    topicId: number,
    cards: {
      question: string;
      answer: string;
      hint?: string;
      difficulty?: number;
      tags?: string;
    }[],
  ) =>
    request<{ imported: number; cards: CardDto[] }>("POST", `/topics/${topicId}/cards/import`, {
      cards,
    }),

  reviewCard: (id: number, rating: string, key: string) =>
    request<CardReviewDto>("POST", `/cards/${id}/review`, { rating }, key),
  dashboard: () => request<DashboardDto>("GET", "/me/dashboard"),
  profile: () => request<ProfileDto>("GET", "/me"),
  updateProfile: async (body: { displayName?: string; icon?: string }) => {
    const profile = await request<ProfileDto>("PATCH", "/me", body);
    // Keep the header's name in step without a new login.
    if (currentUser) publishSession({ ...currentUser, displayName: profile.displayName });
    return profile;
  },
  keepDiagnostics: (share: boolean) => request<void>("PUT", "/me/diagnostics", { share }),

  // Security: sessions and TOTP two-factor
  sessions: () => request<SessionDto[]>("GET", "/auth/sessions"),
  revokeSession: (id: string) => request<void>("DELETE", `/auth/sessions/${id}`),
  totpStatus: () => request<{ enabled: boolean; pending: boolean }>("GET", "/auth/totp"),
  totpSetup: () =>
    request<{ secret: string; otpAuthUri: string; qrCodeDataUri: string }>(
      "POST",
      "/auth/totp/setup",
    ),
  totpEnable: (code: string) =>
    request<{ enabled: boolean }>("POST", "/auth/totp/enable", { code }),
  totpDisable: (code: string) =>
    request<{ enabled: boolean }>("POST", "/auth/totp/disable", { code }),
};
