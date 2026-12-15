import { readFileSync, mkdtempSync, writeFileSync, chmodSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(".github/workflows/deploy-functions.yml", "utf8");
const script = workflow.split("      - name: Deploy\n")[1]
  .split("        run: |\n")[1].split("      - name: Confirmar")[0]
  .split("\n").map(line => line.replace(/^          /, "")).join("\n");

function run(fn: string) {
  const dir = mkdtempSync(join(tmpdir(), "named-deploy-"));
  try {
    const output = join(dir, "args");
    writeFileSync(join(dir, "supabase"), '#!/bin/sh\nprintf "%s\\n" "$@" > "$DEPLOY_TEST_ARGS"\n');
    chmodSync(join(dir, "supabase"), 0o755);
    const result = spawnSync("bash", ["-c", script], { encoding: "utf8", env: {
      ...process.env, PATH: `${dir}:${process.env.PATH}`, FN: fn, REF: "test-project",
      GITHUB_STEP_SUMMARY: join(dir, "summary"), DEPLOY_TEST_ARGS: output,
    } });
    let args: string[] = [];
    try { args = readFileSync(output, "utf8").trim().split("\n"); } catch { /* CLI must not run for invalid names. */ }
    return { status: result.status, args };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

describe("named function release in CI", () => {
  it("confirms noninteractively and deploys only the requested function to the selected project", () => {
    expect(run("intouch-poll")).toEqual({ status: 0,
      args: ["functions", "deploy", "intouch-poll", "--project-ref", "test-project", "--yes"] });
  });
  it("still refuses invalid names before calling the CLI", () => {
    expect(run("intouch-poll;echo bad")).toEqual({ status: 1, args: [] });
  });
});