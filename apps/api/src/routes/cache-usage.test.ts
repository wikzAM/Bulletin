import { MemoryEventLog, type Usage } from "@bulletin/core";
import { expect, it } from "vitest";
import { buildServer } from "../server";

it("aggregates weighted cache reads by role across missions and ignores unmeasured charges", async () => {
  const log = new MemoryEventLog();
  const usage = (input_tokens: number, cache_read_tokens: number, cache_write_tokens: number): Usage =>
    ({ input_tokens, cache_read_tokens, cache_write_tokens, output_tokens: 1000 });
  const charge = (mission_id: string, role: string, measured: Usage) =>
    log.emit({ mission_id, type: "ledger.charged", payload: { role, usage: measured, cost_cents: 1 } });
  await charge("one", "station", usage(30, 60, 10));
  await charge("two", "station", usage(600, 0, 300));
  await charge("two", "general", usage(20, 30, 0));
  await charge("one", "answerer", usage(0, 0, 0));
  await charge("one", "station", usage(0, -100, 0));
  await log.emit({ mission_id: "one", type: "ledger.charged", payload: { cost_cents: 5 } });
  await log.emit({ mission_id: "one", type: "mission.archived", payload: { role: "station", usage: usage(0, 400, 0) } });
  const app = buildServer(log);
  try {
    const response = await app.inject("/hq/cache");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ roles: [
      { role: "answerer", cache_read_tokens: 0, total_input_tokens: 0, cache_read_share: 0 },
      { role: "general", cache_read_tokens: 30, total_input_tokens: 50, cache_read_share: 0.6 },
      { role: "station", cache_read_tokens: 60, total_input_tokens: 1000, cache_read_share: 0.06 },
    ] });
  } finally {
    await app.close();
  }
});
