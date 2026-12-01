import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { EventLog } from "../store/event-log";

const tokenCount = z.number().int().nonnegative();
const measuredCharge = z.object({
  role: z.string().trim().min(1),
  usage: z.object({ input_tokens: tokenCount, cache_read_tokens: tokenCount, cache_write_tokens: tokenCount }),
});

export function registerCacheUsage(app: FastifyInstance, log: EventLog): void {
  app.get("/hq/cache", async () => {
    const totals = new Map<string, { cache_read_tokens: number; total_input_tokens: number }>();
    for (const event of log.events) {
      if (event.type !== "ledger.charged") continue;
      const charge = measuredCharge.safeParse(event.payload);
      if (!charge.success) continue;
      const { role, usage } = charge.data;
      const total = totals.get(role) ?? { cache_read_tokens: 0, total_input_tokens: 0 };
      total.cache_read_tokens += usage.cache_read_tokens;
      total.total_input_tokens += usage.input_tokens + usage.cache_read_tokens + usage.cache_write_tokens;
      totals.set(role, total);
    }
    return { roles: [...totals.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([role, total]) => {
      return {
        role,
        ...total,
        cache_read_share: total.total_input_tokens ? total.cache_read_tokens / total.total_input_tokens : 0,
      };
    }) };
  });
}
