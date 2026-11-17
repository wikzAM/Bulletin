import type { BulletinEvent, EventType, Lane } from "@bulletin/core";

/*
 * Browser code may import only types from @bulletin/core: its index also exports config.ts, which
 * reads node:fs. These records are keyed by the core types, so adding a lane or event type there
 * fails the typecheck here until it is listed.
 */
const LANE_SET: Record<Lane, true> = { open: true, gated: true, closed: true };

const EVENT_TYPE_SET: Record<EventType, true> = {
  "mission.created": true,
  "briefing.versioned": true,
  "plan.proposed": true,
  "plan.approved": true,
  "wave.started": true,
  "unit.started": true,
  "attempt.started": true,
  "attempt.ended": true,
  "dispatch.asked": true,
  "dispatch.answered": true,
  "dispatch.escalated": true,
  "dispatch.posted": true,
  "decision.opened": true,
  "decision.resolved": true,
  "pass.green": true,
  "pass.red": true,
  "unit.sent_back": true,
  "unit.merged": true,
  "unit.held": true,
  "unit.failed": true,
  "unit.blocked": true,
  "ledger.charged": true,
  "budget.paused": true,
  "mission.finished": true,
};

export const EVENT_TYPE_LIST = Object.keys(EVENT_TYPE_SET) as EventType[];

export function isLane(value: unknown): value is Lane {
  return typeof value === "string" && Object.hasOwn(LANE_SET, value);
}

export function isEventType(value: unknown): value is EventType {
  return typeof value === "string" && Object.hasOwn(EVENT_TYPE_SET, value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Validate one SSE message the same way BulletinEventSchema does, filling the same defaults. */
export function parseEvent(value: unknown): BulletinEvent | null {
  if (!isRecord(value)) return null;
  const { id, mission_id, ts, type, unit_id, payload } = value;
  if (typeof id !== "number" || !Number.isInteger(id) || id < 0) return null;
  if (typeof mission_id !== "string" || mission_id.length === 0) return null;
  if (typeof ts !== "string" || !isEventType(type)) return null;
  if (unit_id !== undefined && unit_id !== null && typeof unit_id !== "string") return null;
  if (payload !== undefined && !isRecord(payload)) return null;
  return { id, mission_id, ts, type, unit_id: unit_id ?? null, payload: payload ?? {} };
}
