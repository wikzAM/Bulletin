import type { BulletinEvent } from "@bulletin/core";
import { parseEvent } from "./guards";
import { mockCreateMission, mockEvents, mockMissions, mockQuestions, mockSummaries, mockTreasury } from "./mock";
import type { CreateMissionResponse, MissionDetail, MissionSummary, Question, TreasuryInfo } from "./types";

/**
 * The only module that talks to the API. With NEXT_PUBLIC_API_URL unset, it serves
 * lib/mock.ts so the UI works before the real routes exist.
 */
const API_URL = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ?? "";

export const usingMock = API_URL === "";

const MOCK_EVENT_INTERVAL_MS = 900;
const RECONNECT_DELAY_MS = 2_000;

async function getJson<T>(path: string): Promise<T | null> {
  const res = await fetch(`${API_URL}${path}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GET ${path} failed: ${res.status}`);
  return (await res.json()) as T;
}

export async function listMissions(): Promise<MissionSummary[]> {
  if (usingMock) return mockSummaries();
  return (await getJson<MissionSummary[]>("/missions")) ?? [];
}

export async function getMission(id: string): Promise<MissionDetail | null> {
  if (usingMock) return mockMissions.find((m) => m.id === id) ?? null;
  return getJson<MissionDetail>(`/missions/${encodeURIComponent(id)}`);
}

export async function getTreasury(id: string): Promise<TreasuryInfo | null> {
  if (usingMock) return mockTreasury[id] ?? null;
  return getJson<TreasuryInfo>(`/missions/${encodeURIComponent(id)}/treasury`);
}

export async function listQuestions(): Promise<Question[]> {
  if (usingMock) return mockQuestions.map((q) => ({ ...q }));
  return (await getJson<Question[]>("/questions")) ?? [];
}

/** Answer a question as a person. Mock mode answers in memory, in whichever runtime calls it. */
export async function answerQuestion(id: string, answer: string): Promise<Question> {
  if (usingMock) {
    const q = mockQuestions.find((m) => m.id === id);
    if (!q) throw new Error(`unknown question ${id}`);
    Object.assign(q, { status: "answered", answer, source: "human", answered_at: new Date().toISOString() });
    return { ...q };
  }
  const res = await fetch(`${API_URL}/questions/${encodeURIComponent(id)}/answer`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ answer }),
  });
  if (!res.ok) throw new Error(`POST /questions/${id}/answer failed: ${res.status}`);
  return (await res.json()) as Question;
}

/** Ask the General for a plan. A 4xx with a CreateMissionResponse body still carries the plan errors. */
export async function createMission(goal: string, repo: string): Promise<CreateMissionResponse> {
  if (usingMock) return mockCreateMission(goal, repo);
  const res = await fetch(`${API_URL}/missions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ goal, repo }),
  });
  const body = (await res.json().catch(() => null)) as CreateMissionResponse | null;
  if (body && typeof body === "object" && "ok" in body) return body;
  throw new Error(`POST /missions failed: ${res.status}`);
}

export type ConnectionState = "connecting" | "live" | "reconnecting";

export interface EventSubscription {
  /** Called once per event, in log order. Events at or below the last seen id are never delivered twice. */
  onEvent: (event: BulletinEvent) => void;
  onState?: (state: ConnectionState) => void;
}

/**
 * Stream a mission's events from the start of the log, reconnecting with ?after=<last id> on errors.
 * Returns a function that closes the stream.
 */
export function subscribeEvents(missionId: string, sub: EventSubscription): () => void {
  let lastId = 0;
  const deliver = (event: BulletinEvent) => {
    if (event.id <= lastId) return;
    lastId = event.id;
    sub.onEvent(event);
  };

  if (usingMock) return replayMock(missionId, deliver, sub.onState);

  let closed = false;
  let source: EventSource | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;

  const open = () => {
    sub.onState?.(lastId === 0 ? "connecting" : "reconnecting");
    const url = `${API_URL}/missions/${encodeURIComponent(missionId)}/events?after=${lastId}`;
    source = new EventSource(url);
    source.onopen = () => sub.onState?.("live");
    source.onmessage = (msg: MessageEvent<string>) => {
      let data: unknown;
      try {
        data = JSON.parse(msg.data);
      } catch {
        return;
      }
      const event = parseEvent(data);
      if (event) deliver(event);
    };
    source.onerror = () => {
      source?.close();
      if (closed) return;
      sub.onState?.("reconnecting");
      retry = setTimeout(open, RECONNECT_DELAY_MS);
    };
  };
  open();

  return () => {
    closed = true;
    if (retry) clearTimeout(retry);
    source?.close();
  };
}

function replayMock(
  missionId: string,
  deliver: (event: BulletinEvent) => void,
  onState: EventSubscription["onState"],
): () => void {
  const events = mockEvents[missionId] ?? [];
  let i = 0;
  onState?.("live");
  const timer = setInterval(() => {
    const next = events[i++];
    if (next) deliver(next);
    else clearInterval(timer);
  }, MOCK_EVENT_INTERVAL_MS);
  return () => clearInterval(timer);
}
