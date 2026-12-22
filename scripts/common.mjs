import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, realpathSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

export const root = realpathSync(".");
export const pin = "540be9dd85a55de85a0855c60cbfeefb35552bab";
export const upstream = "https://github.com/career-ops-hq/career-ops.git";
export const trackers = ["data/applications.md", "data/pipeline.md"];
export const optional = [
  "cv.md",
  "config/profile.yml",
  "config/cv-facts.json",
  "portals.yml",
  "modes/_profile.md",
  "modes/_custom.md",
  "data/status-log.tsv",
  "article-digest.md",
];
export const allowed = (p) =>
  trackers.includes(p) ||
  optional.includes(p) ||
  (/^reports\/[\w.-]+\.md$/i.test(p) &&
    !/contact|reference|credential|secret/i.test(p));
export function check(ok, msg) {
  if (!ok) throw Error(msg);
}
export function run(cmd, args, cwd = root, options = {}) {
  try {
    return execFileSync(cmd, args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      maxBuffer: 16 * 1024 * 1024,
      ...options,
    }).trimEnd();
  } catch {
    throw Error(
      cmd +
        " " +
        args[0] +
        " failed. Check access, network and local dependencies. No remote save confirmed.",
    );
  }
}
export const git = (...args) => run("git", args);
export function exists(path) {
  return !!lstatSync(path, { throwIfNoEntry: false });
}
export function regular(base, p) {
  let path = base;
  for (const part of p.split("/")) {
    check(
      part && part !== "." && part !== ".." && !part.includes("\\"),
      "Invalid path",
    );
    path = join(path, part);
    if (exists(path))
      check(
        !lstatSync(path).isSymbolicLink(),
        "Refusing symbolic link at " + p,
      );
  }
  if (exists(path))
    check(
      lstatSync(path).isFile() && lstatSync(path).nlink === 1,
      "Expected a single regular file at " + p,
    );
  return path;
}
export function remoteName(name) {
  check(
    /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9][\w.-]*$/.test(name || ""),
    "Specify the expected GitHub OWNER/REPO",
  );
  return "https://github.com/" + name + ".git";
}
export function privateRepo(name) {
  remoteName(name);
  const repo = JSON.parse(
    run("gh", ["api", "--hostname", "github.com", "repos/" + name]),
  );
  check(
    repo.full_name === name &&
      repo.private === true &&
      repo.visibility === "private" &&
      !repo.fork,
    "Expected a private, non-fork GitHub repository owned by the selected account",
  );
  return repo.default_branch;
}
export function workspace(name) {
  const expected = remoteName(name);
  check(
    realpathSync(git("rev-parse", "--show-toplevel")) === root,
    "Run from the data repository root",
  );
  for (const args of [[], ["--push"]]) {
    const url = git("remote", "get-url", ...args, "--all", "origin");
    check(
      [
        expected,
        expected.slice(0, -4),
        "git@github.com:" + name + ".git",
        "git@github.com:" + name,
      ].includes(url),
      "Unexpected origin or push destination",
    );
  }
  return privateRepo(name);
}
export function checkRoots() {
  const conflicts = Object.keys(process.env).filter(
    (k) =>
      /^CAREER_OPS_(ROOT|DATA_DIR|TRACKER|ADDITIONS|CODE_ROOT|PORTALS|BLACKLIST|CV|PIPELINE)$/.test(
        k,
      ) && process.env[k],
  );
  check(
    !conflicts.length,
    "Resolve path overrides before setup: " + conflicts.join(", "),
  );
  for (const dir of [root, join(root, "career-ops")]) {
    const f = regular(dir, ".env");
    if (existsSync(f))
      check(
        !/^\s*(?:export\s+)?CAREER_OPS_/m.test(readFileSync(f, "utf8")),
        "Review .env overrides before setup",
      );
  }
}
export function main(fn, options = {}) {
  try {
    for (const k of [
      "GIT_DIR",
      "GIT_WORK_TREE",
      "GIT_INDEX_FILE",
      "GIT_OBJECT_DIRECTORY",
    ])
      check(!process.env[k], "Unset " + k + " before continuing");
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { json: { type: "boolean" }, ...options },
    });
    const result = fn(positionals, values);
    console.log(JSON.stringify(result, null, 2));
  } catch (err) {
    console.error(JSON.stringify({ ok: false, error: err.message }));
    process.exitCode = 1;
  }
}
