import { realpathSync, readFileSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  check,
  checkRoots,
  exists,
  main,
  pin,
  regular,
  root,
  run,
  trackers,
  upstream,
  workspace,
} from "./common.mjs";
export function inspect() {
  let auth = false;
  try {
    auth = !!run("gh", [
      "api",
      "--hostname",
      "github.com",
      "user",
      "--jq",
      ".login",
    ]);
  } catch {}
  return {
    node: process.version,
    git: run("git", ["--version"]),
    githubAuthenticated: auth,
    root,
    existing: [
      ...trackers,
      "cv.md",
      "config/profile.yml",
      ".career-ops-data",
      "path-resolver.mjs",
      "career-ops",
    ].filter((p) => exists(join(root, p))),
    overrides: Object.keys(process.env).filter((k) =>
      k.startsWith("CAREER_OPS_"),
    ),
  };
}
export const tools = join(root, "career-ops");
export function verifyTools() {
  check(
    lstatSync(tools).isDirectory() &&
      lstatSync(join(tools, ".git")).isDirectory(),
    "Expected an independent tooling checkout",
  );
  const git = (...args) => run("git", args, tools);
  check(
    git("rev-parse", "HEAD") === pin &&
      git("remote", "get-url", "origin") === upstream &&
      !git("status", "--porcelain", "--untracked-files=no"),
    "Unexpected tooling version, remote or edits. Preserve the existing checkout before reinstalling.",
  );
  const marker = regular(tools, ".career-ops-data");
  check(
    readFileSync(marker, "utf8").trim() === "..",
    "Unexpected tooling data root",
  );
}
export function doctor(name) {
  const branch = workspace(name);
  checkRoots();
  verifyTools();
  for (const p of trackers) check(exists(regular(root, p)), "Missing " + p);
  const state = JSON.parse(
    run(process.execPath, ["doctor.mjs", "--json"], tools),
  );
  check(
    realpathSync(state.data_root) === root,
    "Upstream resolved a different data directory",
  );
  return {
    repository: name,
    branch,
    root,
    pin,
    storage: "ready",
    onboardingNeeded: state.onboardingNeeded,
    missing: state.missing,
  };
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  main(([name]) => doctor(name));
