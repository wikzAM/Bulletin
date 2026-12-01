import { MemoryEventLog } from "@bulletin/core";
import { expect, it } from "vitest";
import { buildServer } from "../server";

it("filters by status before limiting and uses newest creation event first", async () => {
  const log = new MemoryEventLog();
  const ts = "2026-11-17T14:00:00.000Z";
  log.events.push(...["running", "z-first", "a-second", "paused"].map((mission_id, index) => ({
    id: index + 1, mission_id, ts, type: "mission.created" as const, unit_id: null, payload: {},
  })));
  await log.emit({ mission_id: "a-second", type: "plan.proposed" });
  await log.emit({ mission_id: "z-first", type: "plan.proposed" });
  await log.emit({ mission_id: "running", type: "plan.approved" });
  await log.emit({ mission_id: "paused", type: "mission.finished", payload: { paused: true } });
  const app = buildServer(log);
  try {
    const first = await app.inject("/missions?status=planning&limit=1");
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({ missions: [{ id: "a-second", status: "planning" }] });
    const full = await app.inject("/missions?status=planning");
    expect(full.json()).toMatchObject({ missions: [{ id: "a-second" }, { id: "z-first" }] });
    expect((await app.inject("/missions?limit=2")).json()).toMatchObject({ missions: [{ id: "paused" }, { id: "a-second" }] });
    expect((await app.inject("/missions?status=paused")).json()).toMatchObject({ missions: [{ id: "paused" }] });
    expect((await app.inject("/missions?limit=0")).json()).toEqual({ missions: [] });
  } finally {
    await app.close();
  }
});

it.each(["status=unknown", "status=running&status=finished", "limit=-1", "limit=1.5", "limit=9007199254740992", "limit=1&limit=2", "limit=201", "cursor=?", "cursor=a&cursor=b"])(
  "rejects invalid mission list filters (%s)", async (query) => {
    const app = buildServer();
    try {
      const res = await app.inject(`/missions?${query}`);
      expect(res.statusCode).toBe(400);
      expect(res.json()).toEqual({ error: "Invalid request" });
    } finally {
      await app.close();
    }
  },
);


it("paginates 120 missions and keeps the cursor stable when a new mission arrives", async () => {
  const log = new MemoryEventLog();
  for (let index = 1; index <= 120; index++) {
    await log.emit({ mission_id: String(index), type: "mission.created" });
  }
  await log.emit({ mission_id: "120", type: "mission.archived" });
  const app = buildServer(log);
  const ids = (start: number, count: number) => Array.from({ length: count }, (_, index) => String(start - index));
  async function page(query = "") {
    const response = await app.inject("/missions" + query);
    expect(response.statusCode).toBe(200);
    const { missions, next_cursor } = response.json<{ missions: { id: string }[]; next_cursor?: string }>();
    return { missions: missions.map(({ id }) => id), next_cursor };
  }
  try {
    const first = await page();
    expect(first.missions).toEqual(ids(119, 50));
    expect(first.next_cursor).toEqual(expect.any(String));
    await log.emit({ mission_id: "new", type: "mission.created" });
    const second = await page("?cursor=" + first.next_cursor);
    expect(second.missions).toEqual(ids(69, 50));
    expect(second.next_cursor).toEqual(expect.any(String));
    const last = await page("?cursor=" + second.next_cursor);
    expect(last).toEqual({ missions: ids(19, 19), next_cursor: undefined });
    const all = await page("?limit=200&archived=1");
    expect(all).toEqual({ missions: ["new", ...ids(120, 120)], next_cursor: undefined });
    const archivedFirst = await page("?limit=1&archived=1");
    expect(archivedFirst.missions).toEqual(["new"]);
    expect((await page("?limit=1&archived=1&cursor=" + archivedFirst.next_cursor)).missions).toEqual(["120"]);
  } finally {
    await app.close();
  }
});
