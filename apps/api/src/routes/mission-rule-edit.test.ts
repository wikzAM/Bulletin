import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MemoryEventLog } from "@bulletin/core";
import { git } from "@bulletin/runners/git";
import { expect, it, vi } from "vitest";
import { buildServer } from "../server";

it("commits rule edits on the base branch and drops the removed constraint from the next plan", async () => {
  const repo = await mkdtemp(join(tmpdir(), "bulletin-rules-"));
  const log = new MemoryEventLog();
  const modelCall = vi.fn(async (_system: string, _user: string) => JSON.stringify({
    briefing_version: 1,
    units: [{ id: "demo", title: "Demo", task: "Update the readme", files: ["README.md"] }],
  }));
  const app = buildServer(log, { modelCall });
  const url = "/missions/demo/rules/base";
  const nextMission = () => app.inject({ method: "POST", url: "/missions", payload: { goal: "Update docs", repo } });
  const add = "- Keep notes alphabetical.";
  const replacement = "- Keep notes grouped by author.";
  try {
    await git(repo, "init", "-b", "main");
    await git(repo, "config", "user.name", "Rule fixture");
    await git(repo, "config", "user.email", "fixture@example.invalid");
    await mkdir(join(repo, ".bulletin"));
    await writeFile(join(repo, ".bulletin", "rules.md"), "# Rules\n- Existing rule.\n");
    await writeFile(join(repo, "README.md"), "Demo");
    await git(repo, "add", ".");
    await git(repo, "commit", "-m", "Seed");
    const start = await git(repo, "rev-parse", "HEAD");
    await log.emit({ mission_id: "demo", type: "mission.created", payload: { repo, base: "main" } });

    const list = await app.inject(url);
    expect(list.statusCode).toBe(200);
    expect(list.json()).toEqual({ mission_id: "demo", branch: "main", commit: start, rules: ["- Existing rule."], lessons: null });
    const added = await app.inject({ method: "POST", url, payload: { rule: add } });
    expect(added.statusCode).toBe(200);
    expect(added.json()).toMatchObject({ rules: ["- Existing rule.", add] });
    const edited = await app.inject({ method: "PATCH", url, payload: { rule: add, replacement } });
    expect(edited.statusCode).toBe(200);
    expect(edited.json()).toMatchObject({ rules: ["- Existing rule.", replacement] });
    expect((await nextMission()).statusCode).toBe(201);
    expect(modelCall.mock.calls.at(-1)?.[1]).toContain(replacement);

    const removed = await app.inject({ method: "DELETE", url, payload: { rule: replacement } });
    expect(removed.statusCode).toBe(200);
    expect(removed.json()).toMatchObject({ rules: ["- Existing rule."] });
    expect((await nextMission()).statusCode).toBe(201);
    expect(modelCall.mock.calls.at(-1)?.[1]).not.toContain(replacement);
    expect(await git(repo, "status", "--porcelain")).toBe("");
    const commits = (await git(repo, "rev-list", "--reverse", start + "..main")).split("\n");
    expect(commits).toHaveLength(3);
    for (const commit of commits) {
      expect(await git(repo, "diff-tree", "--no-commit-id", "--name-only", "-r", commit)).toBe(".bulletin/rules.md");
    }
    expect(log.events.filter(({ type }) => String(type) === "rule.changed")).toMatchObject(
      ["add", "edit", "remove"].map((operation, index) => ({
        mission_id: "demo", payload: { operation, branch: "main", commit: commits[index] },
      })),
    );

    await writeFile(join(repo, "README.md"), "Uncommitted");
    expect((await app.inject({ method: "POST", url, payload: { rule: add } })).statusCode).toBe(409);
    expect(await git(repo, "rev-parse", "HEAD")).toBe(commits.at(-1));
  } finally {
    await app.close();
    await rm(repo, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 });
  }
}, 120_000);
