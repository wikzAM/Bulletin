import type { BulletinEvent } from "@bulletin/core";

export function budgetIncrease(event: BulletinEvent): number | undefined {
  const { kind, choice, budget_cents } = event.payload;
  if (event.type === "decision.resolved" && kind === "budget_increase" && choice === "approve" &&
      typeof budget_cents === "number" && Number.isSafeInteger(budget_cents) && budget_cents >= 0) return budget_cents;
}

export function startsMissionExecution(event: BulletinEvent): boolean {
  const { type } = event;
  return type === "plan.approved" || type === "mission.resumed" || type === "wave.started" || budgetIncrease(event) !== undefined;
}

export function endsMissionExecution({ type }: BulletinEvent): boolean {
  return type === "mission.finished" || type === "mission.interrupted";
}

export function lastMissionExecution(events: readonly BulletinEvent[]): BulletinEvent | undefined {
  return events.findLast((event) => startsMissionExecution(event) || endsMissionExecution(event));
}

export function isInterrupted(event: BulletinEvent | undefined): boolean {
  return event?.type === "mission.interrupted" || (event?.type === "mission.finished" && event.payload.interrupted === true);
}
