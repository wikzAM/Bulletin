import { lstat, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { integrationBranch } from "@bulletin/runners";
import { addDetachedWorktree, git, removeWorktree, tryGit } from "@bulletin/runners/git";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { EventLog } from "../store/event-log";
import { validateIdParams } from "./request-validation";

export type ReadGit = typeof tryGit;
const objectId = /^(?:[a-f\d]{40}|[a-f\d]{64})$/i;

const rulesPath = ".bulletin/rules.md";
const baseRulesRoute = "/missions/:id/rules/base";
const ruleText = z.string().trim().min(1).max(2000).regex(/^[^#\r\n\0][^\r\n\0]*$/);
const ruleBody = z.strictObject({ rule: ruleText });
const editBody = ruleBody.extend({ replacement: ruleText });
type RuleOperation = "add" | "edit" | "remove";

function ruleLines(markdown: string): string[] {
  return markdown.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
}

function changeRule(markdown: string, operation: RuleOperation, rule: string, replacement: string | undefined): string | undefined {
  const lines = markdown.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  const matches = lines.flatMap((line, index) => line.trim() === rule ? [index] : []);
  if (operation === "add") {
    if (matches.length) return undefined;
    lines.push(rule);
  } else {
    const index = matches[0];
    if (index === undefined || matches.length !== 1) return undefined;
    if (replacement !== undefined && lines.some((line) => line.trim() === replacement)) return undefined;
    lines.splice(index, 1, ...(replacement === undefined ? [] : [replacement]));
  }
  return lines.length ? lines.join("\n") + "\n" : "";
}

async function checkoutForBranch(repo: string, ref: string): Promise<string | undefined> {
  const entries = (await git(repo, "worktree", "list", "--porcelain", "-z")).split("\0\0");
  for (const entry of entries) {
    const fields = entry.split("\0");
    if (fields.includes("branch " + ref)) return fields.find((field) => field.startsWith("worktree "))?.slice(9);
  }
}

async function prepareRuleCommit(repo: string, parent: string, markdown: string, operation: RuleOperation): Promise<string> {
  const original = await git(repo, "ls-tree", parent, "--", rulesPath);
  if (original && !/^100(?:644|755) blob /.test(original)) throw new Error("Invalid rules file");
  const temporary = await mkdtemp(join(tmpdir(), "bulletin-rule-edit-"));
  const worktree = join(temporary, "worktree");
  try {
    await addDetachedWorktree(repo, worktree, parent);
    const path = join(worktree, rulesPath);
    const directory = dirname(path);
    const existing = await lstat(directory).catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      return undefined;
    });
    if (existing && !existing.isDirectory()) throw new Error("Invalid rules directory");
    await mkdir(directory, { recursive: true });
    await writeFile(path, markdown, "utf8");
    await git(worktree, "add", "-f", "--", rulesPath);
    await git(worktree, "commit", "--only", "-m", "Bulletin: " + operation + " rule", "--", rulesPath);
    return await git(worktree, "rev-parse", "HEAD");
  } finally {
    await removeWorktree(repo, worktree);
    await rm(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function advanceBase(repo: string, ref: string, parent: string, commit: string): Promise<void> {
  const checkout = await checkoutForBranch(repo, ref);
  if (checkout === undefined) {
    await git(repo, "update-ref", ref, commit, parent);
    return;
  }
  if (await git(checkout, "status", "--porcelain") ||
      await git(checkout, "symbolic-ref", "HEAD") !== ref ||
      await git(checkout, "rev-parse", "HEAD") !== parent) {
    throw new Error("Base checkout changed");
  }
  await git(checkout, "merge", "--ff-only", "--no-autostash", commit);
}

export function registerMissionRules(app: FastifyInstance, log: EventLog, readGit: ReadGit = tryGit): void {
  app.get<{ Params: { id: string } }>("/missions/:id/rules", { preValidation: validateIdParams }, async (request, reply) => {
    const { id } = request.params;
    const created = log.events.find((event) => event.mission_id === id && event.type === "mission.created");
    if (!created) return reply.code(404).send({ error: "Mission not found" });

    const { repo } = created.payload;
    if (typeof repo !== "string" || repo.trim() === "") {
      return reply.code(404).send({ error: "Mission integration branch not found" });
    }
    const branch = integrationBranch(id);
    const tip = await readGit(repo, "rev-parse", "--verify", `refs/heads/${branch}^{commit}`);
    const commit = tip.stdout.trim();
    if (tip.code !== 0 || !objectId.test(commit)) {
      return reply.code(404).send({ error: "Mission integration branch not found" });
    }

    const [rules, lessons] = await Promise.all([
      readGit(repo, "show", `${commit}:.bulletin/rules.md`),
      readGit(repo, "show", `${commit}:.bulletin/lessons.md`),
    ]);
    return {
      mission_id: id,
      branch,
      rules: rules.code === 0 ? rules.stdout : null,
      lessons: lessons.code === 0 ? lessons.stdout : null,
    };
  });

  const pending = new Set<string>();
  for (const [method, operation] of [["GET", null], ["POST", "add"], ["PATCH", "edit"], ["DELETE", "remove"]] as const) {
    app.route<{ Params: { id: string } }>({
      method, url: baseRulesRoute, preValidation: validateIdParams,
      async handler(request, reply) {
        const id = request.params.id;
        const created = log.events.find((event) => event.mission_id === id && event.type === "mission.created");
        if (!created) return reply.code(404).send({ error: "Mission not found" });
        const { repo, base: branch } = created.payload;
        if (typeof repo !== "string" || !repo.trim() || typeof branch !== "string" || !branch.trim()) {
          return reply.code(409).send({ error: "Mission has no editable local base branch" });
        }
        const parsed = operation === null ? undefined : (operation === "edit" ? editBody : ruleBody).safeParse(request.body);
        if (parsed && !parsed.success) return reply.code(400).send({ error: "Invalid request" });

        const ref = "refs/heads/" + branch;
        const key = repo + "\0" + ref;
        if (operation !== null && pending.has(key)) return reply.code(409).send({ error: "Rule edit in progress" });
        if (operation !== null) pending.add(key);
        try {
          const tip = await readGit(repo, "show-ref", "--verify", "--hash", ref);
          let commit = tip.stdout.trim();
          if (tip.code !== 0 || !objectId.test(commit)) {
            return reply.code(409).send({ error: "Mission has no editable local base branch" });
          }
          const [rulesFile, lessonsFile] = await Promise.all([
            readGit(repo, "show", commit + ":" + rulesPath),
            readGit(repo, "show", commit + ":.bulletin/lessons.md"),
          ]);
          let markdown = rulesFile.code === 0 ? rulesFile.stdout : "";
          if (operation !== null && parsed?.success) {
            const { rule } = parsed.data;
            const replacement = "replacement" in parsed.data && typeof parsed.data.replacement === "string"
              ? parsed.data.replacement : undefined;
            const changed = changeRule(markdown, operation, rule, replacement);
            if (changed === undefined) return reply.code(409).send({ error: "Rule conflicts with the current rules" });
            try {
              const next = await prepareRuleCommit(repo, commit, changed, operation);
              await advanceBase(repo, ref, commit, next);
              commit = next;
            } catch {
              return reply.code(409).send({ error: "Base branch could not be updated" });
            }
            await log.emit({ mission_id: id, type: "rule.changed", payload: { operation, branch, commit } });
            markdown = changed;
          }
          return { mission_id: id, branch, commit, rules: ruleLines(markdown), lessons: lessonsFile.code === 0 ? lessonsFile.stdout : null };
        } finally {
          if (operation !== null) pending.delete(key);
        }
      },
    });
  }
}
