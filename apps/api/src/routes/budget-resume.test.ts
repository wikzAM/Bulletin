import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MemoryEventLog, type PricesConfig } from "@bulletin/core";
import { git } from "@bulletin/runners/git";
import { StubRunner } from "@bulletin/runners/stub-runner";
import { expect, it, vi } from "vitest";
import { runMission } from "../orchestrator/run-mission";
import { buildServer } from "../server";

const prices: PricesConfig = {
  currency: "USD", unit: "per_million_tokens", as_of: "test",
  models: { test: { input: 1, output: 0, cache_write: 0, cache_read: 0 } },
};
const tiers = { station: "test" };

it("approves a real budget pause and continues remaining Git work without double charging", async () => {
  const directory = await mkdtemp(join(tmpdir(), "bulletin-budget-resume-"));
  const repo = join(directory, "repo");
  const scratchDir = join(directory, "scratch");
  const log = new MemoryEventLog();
  const started: string[] = [];
  const mission_id = "demo";
  const app = buildServer(log, {
    pricing: { prices, tiers },
    async startMission(input) {
      const runner = new StubRunner(repo, join(scratchDir, "stations"), ({ unit: { id: unitId } }) => {
        started.push(unitId);
        return { files: { [unitId + ".txt"]: "1\n" }, usage: { input_tokens: unitId === "first" ? 2_500_000 : 200_000 } };
      });
      return runMission({ ...input, scratchDir, runner, prices, tiers, parallel: 1,
        testCommand: "node check.mjs", allowedCommands: ["node *"] });
    },
  });
  try {
    await mkdir(repo);
    await git(repo, "init", "-q", "-b", "main");
    await git(repo, "config", "user.name", "Budget fixture");
    await git(repo, "config", "user.email", "fixture@example.invalid");
    await git(repo, "config", "commit.gpgsign", "false");
    await writeFile(join(repo, "first.txt"), "0\n");
    await writeFile(join(repo, "second.txt"), "0\n");
    await writeFile(join(repo, "check.mjs"), "process.exit(0);\n");
    await git(repo, "add", ".");
    await git(repo, "commit", "-qm", "Fixture base");
    const unit = (id: string) => ({
      id, title: id, task: "Update " + id, files: [id + ".txt"], estimate: { input_tokens: 1_000_000, output_tokens: 0 },
    });
    await log.emit({ mission_id, type: "mission.created", payload: { repo, base: "main", budget_cents: 300 } });
    await log.emit({ mission_id, type: "plan.proposed", payload: {
      plan: { briefing_version: 1, units: [unit("first"), { ...unit("second"), needs: [{ unit: "first", reads: "first.txt" }] }] },
    } });
    expect((await app.inject({ method: "POST", url: "/missions/demo/approve" })).statusCode).toBe(202);
    await vi.waitFor(() => expect(log.events.at(-1)).toMatchObject({ type: "mission.finished", payload: { paused: true } }), { timeout: 45_000 });
    expect(started).toEqual(["first"]);
    expect((await app.inject("/missions/demo/decisions")).json()).toMatchObject({ decisions: [
      { unit_id: "second", payload: { kind: "budget_increase", budget_cents: 300, suggested_budget_cents: 350 } },
    ] });
    const url = "/missions/demo/decisions/second/resolve";
    expect((await app.inject({ method: "POST", url, payload: { choice: "approve", budget_cents: 300 } })).statusCode).toBe(409);
    const approved = await app.inject({ method: "POST", url, payload: { choice: "approve" } });
    expect(approved.statusCode).toBe(200);
    expect(approved.json()).toMatchObject({
      type: "decision.resolved", payload: { kind: "budget_increase", choice: "approve", budget_cents: 350 },
    });
    await vi.waitFor(() => expect(log.events.at(-1)).toMatchObject({ type: "mission.finished", payload: { paused: false } }), { timeout: 45_000 });
    expect(started).toEqual(["first", "second"]);
    expect((await app.inject("/missions/demo/treasury")).json()).toMatchObject({ budget_cents: 350, cost_cents: 270, charges: 2 });
    expect((await app.inject("/missions/demo/decisions")).json()).toEqual({ decisions: [] });
    expect((await app.inject("/missions/demo/report")).json()).toMatchObject({ units: [
      { id: "first", estimated_cents: 100, actual_cents: 250 },
      { id: "second", estimated_cents: 100, actual_cents: 20 },
    ] });
    expect(await git(repo, "show", "bulletin/demo/integration:first.txt")).toBe("1");
    expect(await git(repo, "show", "bulletin/demo/integration:second.txt")).toBe("1");
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}, 120_000);
