import type { Plan, Unit } from "@bulletin/core";
import { copy } from "./copy";

export const GOAL_MIN_LENGTH = 10;
export const GOAL_MAX_LENGTH = 2000;

const GITHUB_REPO = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/;
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

export interface NewMissionInput {
  goal: string;
  repo: string;
}

export type NewMissionCheck =
  | { ok: true; value: NewMissionInput }
  | { ok: false; errors: Partial<Record<keyof NewMissionInput, string>> };

/** The repository is a local folder (local runner) or a GitHub URL (cloud runner), per spec F1. */
export function validateNewMission(input: NewMissionInput): NewMissionCheck {
  const e = copy.newMission.errors;
  const goal = input.goal.trim();
  const repo = input.repo.trim();
  const errors: Partial<Record<keyof NewMissionInput, string>> = {};

  if (goal.length === 0) errors.goal = e.goalEmpty;
  else if (goal.length < GOAL_MIN_LENGTH) errors.goal = e.goalShort(GOAL_MIN_LENGTH);
  else if (goal.length > GOAL_MAX_LENGTH) errors.goal = e.goalLong(GOAL_MAX_LENGTH);

  if (repo.length === 0) errors.repo = e.repoEmpty;
  else if (HAS_SCHEME.test(repo) && !GITHUB_REPO.test(repo)) errors.repo = e.repoUrl;

  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: { goal, repo } };
}

export interface PlanBatches {
  waves: Unit[][];
  /** Units in a cycle or waiting on a unit the plan lacks. The validator reports why. */
  unplaced: Unit[];
}

/** Group units the way the engine runs them: each joins the first batch after everything it needs. */
export function planBatches(plan: Plan): PlanBatches {
  const placed = new Set<string>();
  const waves: Unit[][] = [];
  let remaining = plan.units;

  for (;;) {
    const wave = remaining.filter((u) => u.needs.every((n) => placed.has(n.unit)));
    if (wave.length === 0) break;
    waves.push(wave);
    for (const u of wave) placed.add(u.id);
    remaining = remaining.filter((u) => !placed.has(u.id));
  }
  return { waves, unplaced: remaining };
}
