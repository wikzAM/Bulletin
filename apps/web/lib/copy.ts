import type { Lane, UnitStatus } from "@bulletin/core";

/**
 * Every word the UI shows lives here. Code and logs keep the glossary names (mission, unit, lane);
 * the screen uses plain language until the themed copy is tested with users.
 */
export const copy = {
  appName: "Bulletin",
  tagline: "Turn a goal into a plan, and a plan into checked work.",
  missionList: {
    title: "Projects",
    empty: "No projects yet.",
    goal: "Goal",
    status: "Status",
    progress: "Tasks done",
    started: "Started",
    open: "Open",
  },
  missionPage: {
    back: "All projects",
    tasks: "Tasks",
    activity: "Activity",
    activityEmpty: "Nothing has happened yet.",
    stage: "Stage",
    attempts: "Tries",
    spent: "Spent",
    lastReason: "Last problem",
    connection: { connecting: "Connecting", live: "Live", reconnecting: "Reconnecting" },
    notFound: "That project does not exist.",
    finished: "Finished",
    batch: (n: number) => `Batch ${n}`,
    unplanned: "Not in the plan",
  },
  treasury: {
    title: "Spending",
    spentOf: (spent: string, budget: string) => `${spent} of ${budget}`,
    spentNoBudget: (spent: string) => `${spent} spent, no budget set`,
    remaining: (left: string) => `${left} left`,
    levels: {
      ok: { label: "Within budget", icon: "✓" },
      warning: { label: "Over 80% of budget", icon: "⚠" },
      over: { label: "Over budget", icon: "✕" },
      unknown: { label: "No budget", icon: "–" },
    },
    paused: "Paused until someone approves more budget.",
    perTask: "By task",
    none: "Nothing spent yet.",
  },
  missionStatus: {
    interview: "Gathering requirements",
    planning: "Planning",
    running: "In progress",
    finished: "Finished",
    failed: "Stopped",
  },
} as const;

export const STATUS_LABELS: Record<UnitStatus, { label: string; icon: string }> = {
  pending: { label: "Waiting", icon: "○" },
  running: { label: "Working", icon: "◐" },
  green: { label: "Checks passed", icon: "✓" },
  red: { label: "Checks failed, retrying", icon: "↺" },
  held: { label: "Needs approval", icon: "⏸" },
  merged: { label: "Done", icon: "●" },
  failed: { label: "Failed", icon: "✕" },
  blocked: { label: "Blocked", icon: "⊘" },
};

export const LANE_LABELS: Record<Lane, string> = {
  open: "Merges on pass",
  gated: "Merges on first-try pass",
  closed: "Always needs approval",
};
