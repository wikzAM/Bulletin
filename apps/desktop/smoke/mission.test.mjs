import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import process from "node:process";
import test from "node:test";
import { URL } from "node:url";
import { chromium } from "playwright";
import { build, preview } from "vite";
import { createApplication } from "../../api/src/application.ts";
import { git } from "../../../packages/runners/src/git.ts";
import { StubRunner } from "../../../packages/runners/src/stub-runner.ts";

const question = "What value should the file contain?";
const briefing = [
  "# Briefing: Set the fixture value", "## Goal", "Set the value to 1.", "## Users", "Desktop test users.",
  "## Features", "Write the requested value.", "## Constraints", "Use the local fixture repository.",
  "## Out of scope", "Publishing the work.", "## Decisions log",
].join("\n");

async function seedRepo(repo) {
  await mkdir(repo);
  await git(repo, "init", "-q", "-b", "main");
  await git(repo, "config", "user.name", "Desktop fixture");
  await git(repo, "config", "user.email", "fixture@example.invalid");
  await git(repo, "config", "commit.gpgsign", "false");
  await writeFile(join(repo, "value.txt"), "0\n");
  await writeFile(join(repo, "check.mjs"), [
    'import assert from "node:assert/strict";',
    'import { readFileSync } from "node:fs";',
    'assert.equal(readFileSync("value.txt", "utf8").trim(), "1");',
  ].join("\n"));
  await git(repo, "add", ".");
  await git(repo, "commit", "-qm", "Fixture base");
}

test("desktop browser runs a project from interview to receipt over HTTP and SSE", { timeout: 150_000 }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "bulletin-browser-smoke-"));
  const repo = join(directory, "repo");
  const buildDirectory = join(directory, "site");
  const desktop = resolve(import.meta.dirname, "..");
  const attemptReady = Promise.withResolvers();
  let api, site, browser;
  t.after(async () => {
    attemptReady.resolve();
    await browser?.close();
    try {
      await site?.close();
    } finally {
      try {
        await api?.close();
      } finally {
        await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
      }
    }
  });

  Object.assign(process.env, {
    BULLETIN_RESOURCE_DIR: resolve(desktop, "../.."),
    BULLETIN_DATA_DIR: join(directory, "data"),
    BULLETIN_SCRATCH_DIR: directory,
    BULLETIN_EVENT_STORE: "sqlite",
    BULLETIN_API_TOKEN: "",
    BULLETIN_RUNNER: "test-fixture",
    VITE_API_URL: "/api",
  });
  await seedRepo(repo);
  ({ app: api } = await createApplication({
    async interviewerCall(_system, input) {
      const { answers } = JSON.parse(input);
      return JSON.stringify(answers.length ? { markdown: briefing } : { question });
    },
    async modelCall(_system, input) {
      assert.match(input, /Set the value to 1\./);
      assert.match(input, /value\.txt/);
      return JSON.stringify({ briefing_version: 1, units: [{
        id: "write-value", title: "Write the value", task: "Write 1 to value.txt",
        files: ["value.txt"], acceptance: ["node check.mjs"],
        estimate: { input_tokens: 1000, output_tokens: 100 },
      }] });
    },
    async answererCall() { return "SILENT"; },
    async createRunner(repository, scratch) {
      const runner = new StubRunner(repository, join(scratch, "stations"), () => ({ files: { "value.txt": "1\n" } }));
      const start = runner.startAttempt.bind(runner);
      runner.startAttempt = async (input) => {
        await attemptReady.promise;
        return start(input);
      };
      return runner;
    },
    testCommand: "node check.mjs",
  }));
  const address = await api.listen({ host: "127.0.0.1", port: 0 });
  const viteOptions = { root: desktop, build: { outDir: buildDirectory, emptyOutDir: true }, logLevel: "warn" };
  await build(viteOptions);
  site = await preview({ ...viteOptions, preview: {
    host: "127.0.0.1", port: 0, proxy: { "/api": { target: address, rewrite: (path) => path.slice(4) } },
  } });
  const { port } = site.httpServer.address();
  browser = await chromium.launch();
  const page = await browser.newPage();
  page.setDefaultTimeout(25_000);
  await page.goto("http://127.0.0.1:" + port + "/new");
  await page.getByLabel("What should be built?").fill("Set the fixture value to 1.");
  await page.getByLabel("Where is the code?").fill(repo);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("heading", { name: question }).waitFor();
  await page.getByLabel("Your answer (optional)").fill("Use the value 1.");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("heading", { name: "Review the requirements" }).waitFor();
  assert.match(await page.getByRole("textbox", { name: "Requirements", exact: true }).inputValue(), /Set the value to 1\./);
  await page.getByRole("button", { name: "Make a plan" }).click();
  await page.getByRole("heading", { name: "Proposed plan" }).waitFor();
  await page.getByRole("heading", { name: "Write the value" }).waitFor();

  const [stream] = await Promise.all([
    page.waitForResponse((response) => response.request().resourceType() === "eventsource" &&
      new URL(response.url()).pathname.endsWith("/events")),
    page.getByRole("link", { name: "Open the project" }).click(),
  ]);
  assert.equal(stream.status(), 200);
  assert.match(stream.headers()["content-type"], /^text\/event-stream/);
  await page.getByRole("heading", { name: "Ready to start" }).waitFor();
  await page.getByRole("button", { name: "Approve plan and start" }).click();
  await page.getByRole("log").getByText(/work started/).waitFor();
  attemptReady.resolve();
  await page.getByRole("log").getByText(/done and added to the project/).waitFor();
  await page.getByRole("region", { name: "Receipt" }).getByText("1 shipped", { exact: true }).waitFor();
});
