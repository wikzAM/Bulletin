import { describe, expect, it } from "vitest";
import type { BulletinEvent, EventType } from "@bulletin/core";
import { toMissionSummaries } from "../lib/api-adapters";
import { copy } from "../lib/copy";
import { pauseNotice } from "../lib/ending";
import { demoScenario, demoState } from "../lib/fixtures";
import { summarizeTreasury } from "../lib/treasury";
import type { PlannedUnit } from "../lib/types";
import { describeEvent, reduceEvents } from "../lib/war-table";

const units: PlannedUnit[] = [{ id: "store", title: "Store", lane: "open", wave: 1, needs: [] }];

let nextId = 1;
function ev(type: EventType, unitId: string | null, payload: Record<string, unknown> = {}): BulletinEvent {
  return { id: nextId++, mission_id: "m1", ts: "2026-11-17T09:00:00.000Z", type, unit_id: unitId, payload };
}

/** What the engine emits when spend reaches the mission budget (apps/api run-mission.ts). */
const pausedRun = [
  ev("plan.approved", null),
  ev("attempt.started", "store", { attempt: 1 }),
  ev("ledger.charged", "store", { attempt: 1, cost_cents: 21 }),
  ev("budget.paused", "store", { spent_cents: 21, budget_cents: 20 }),
  ev("mission.finished", null, { stopped: false, paused: true, shipped: 0, held: 0, failed: 0, blocked: 1 }),
];

describe("a project paused by its spending limit", () => {
  it("ends as paused, not stopped or done", () => {
    expect(reduceEvents(units, pausedRun).ending).toBe("paused");
  });

  it("says so in the activity feed, even though the pause event names a task", () => {
    expect(describeEvent(pausedRun[3]!, { store: "Store" })).toBe("Paused: spending limit reached");
    expect(describeEvent(pausedRun[4]!, { store: "Store" })).toBe("Project paused: spending limit reached");
  });

  it("shows spent against the limit from the pause event, and explains how to go on", () => {
    const state = reduceEvents(units, pausedRun);
    const notice = pauseNotice(state, summarizeTreasury(state, { budget_cents: 20 }));
    expect(notice).toEqual({
      title: "Paused: spending limit reached",
      detail: "Spent 21¢ of the 20¢ limit.",
      explain: copy.pause.explain,
    });
    expect(copy.pause.explain).toMatch(/raise/i);
  });

  it("falls back to the spending summary when the pause event has no numbers", () => {
    const state = reduceEvents(units, [ev("ledger.charged", "store", { cost_cents: 5 }), ev("budget.paused", null)]);
    expect(pauseNotice(state, summarizeTreasury(state, { budget_cents: 5 }))?.detail).toBe("Spent 5¢ of the 5¢ limit.");
  });

  it("is null while not paused", () => {
    const state = reduceEvents(units, pausedRun.slice(0, 3));
    expect(pauseNotice(state, summarizeTreasury(state, { budget_cents: 20 }))).toBeNull();
  });

  it("is listed as paused when the API reports it", () => {
    const list = toMissionSummaries({ missions: [{ id: "a", status: "paused" }, { id: "b", status: "finished", paused: true }] });
    expect(list.map((m) => m.status)).toEqual(["paused", "paused"]);
    expect(copy.missionStatus.paused).toBe("Paused");
  });
});

describe("the paused demo", () => {
  it("follows the engine: the pause comes when spend reaches the budget, then the project ends paused", () => {
    const scenario = demoScenario("paused")!;
    const pause = scenario.events.find((e) => e.type === "budget.paused");
    expect(Number(pause?.payload.spent_cents)).toBeGreaterThanOrEqual(Number(pause?.payload.budget_cents));
    const state = demoState(scenario);
    expect(state.ending).toBe("paused");
    expect(pauseNotice(state, summarizeTreasury(state, scenario.treasury))).not.toBeNull();
  });
});
