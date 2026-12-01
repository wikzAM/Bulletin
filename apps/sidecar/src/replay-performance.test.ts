import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { SqliteEventLog } from "../../api/src/store/sqlite-event-log";

const eventCount = 20_000;

it("answers health over stdio before replaying all 20,000 saved events", async () => {
  const directory = await mkdtemp(join(tmpdir(), "bulletin-replay-"));
  try {
    const path = join(directory, "events.sqlite");
    const log = await SqliteEventLog.open(path);
    await log.close();
    const database = new DatabaseSync(path);
    try {
      database.exec(`
        WITH RECURSIVE counter(n) AS (
          VALUES (1) UNION ALL SELECT n + 1 FROM counter WHERE n < ${eventCount}
        )
        INSERT INTO events (mission_id, ts, type, payload)
        SELECT 'bulk', '2026-11-23T12:00:00.000Z',
          CASE n WHEN 1 THEN 'mission.created' WHEN ${eventCount} THEN 'mission.finished'
            ELSE 'dispatch.posted' END, '{}'
        FROM counter
      `);
    } finally {
      database.close();
    }

    const child = spawn(process.execPath, ["--import", "tsx", fileURLToPath(new URL("main.ts", import.meta.url))], {
      env: {
        ...process.env, BULLETIN_DATA_DIR: directory, BULLETIN_SCRATCH_DIR: directory,
        BULLETIN_EVENT_STORE: "sqlite", BULLETIN_RUNNER: "claude", BULLETIN_PROVIDER: "", BULLETIN_API_TOKEN: "",
      },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    const exited = once(child, "close");
    let stderr = "";
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk; });
    child.stdin.on("error", () => {});
    const deadline = setTimeout(() => child.kill(), 60_000);
    const output = createInterface({ input: child.stdout });
    try {
      const send = (id: number, method: string, params?: object) =>
        child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      send(1, "subscribe", { mission_id: "bulk" });
      let delivered = 0;
      let health = false;
      let subscription = false;
      for await (const line of output) {
        const frame = JSON.parse(line) as {
          id?: number;
          result?: unknown;
          method?: string;
          params?: { subscription_id: number; event: { id: number } };
        };
        if (frame.id === 1) {
          expect(frame.result).toEqual({ subscription_id: 1 });
          subscription = true;
        } else if (frame.id === 2) {
          expect(frame.result).toEqual({ status: "ok", service: "api" });
          expect(delivered).toBeLessThan(eventCount);
          health = true;
        } else if (frame.method === "event") {
          delivered++;
          if (frame.params?.event.id !== delivered || frame.params.subscription_id !== 1) {
            throw new Error("Expected the next sequential event: " + delivered);
          }
          if (delivered === 1) send(2, "health");
        }
        if (health && delivered === eventCount) break;
      }
      expect({ subscription, delivered, health }, stderr).toEqual({ subscription: true, delivered: eventCount, health: true });
      child.stdin.end();
      expect(await exited).toEqual([0, null]);
    } finally {
      clearTimeout(deadline);
      output.close();
      child.kill();
      await exited;
    }
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}, 65_000);
