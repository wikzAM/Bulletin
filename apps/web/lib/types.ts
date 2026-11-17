import type { Lane } from "@bulletin/core";

/**
 * Response shapes the web app expects from the API (GET /missions, GET /missions/:id).
 * Assumed until docs/API.md lands; only lib/api.ts and lib/mock.ts produce these.
 */
export type MissionStatus = "interview" | "planning" | "running" | "finished" | "failed";

export interface MissionSummary {
  id: string;
  goal: string;
  status: MissionStatus;
  created_at: string;
  units_total: number;
  units_done: number;
}

/** A unit as the approved plan describes it. Live status comes from the event stream, not from here. */
export interface PlannedUnit {
  id: string;
  title: string;
  lane: Lane;
  wave: number;
  needs: string[];
}

/** GET /missions/:id/treasury. Spend is taken from ledger.charged events, so only the budget is needed here. */
export interface TreasuryInfo {
  budget_cents: number;
}

export interface MissionDetail extends MissionSummary {
  repo: string;
  units: PlannedUnit[];
}
