import fs from "node:fs";
import { mkdirSync, writeFileSync, readFileSync, lstatSync } from "node:fs";
import { join } from "node:path";
import {
  check,
  checkRoots,
  exists,
  git,
  main,
  pin,
  privateRepo,
  regular,
  remoteName,
  root,
  run,
  trackers,
  upstream,
  workspace,
} from "./common.mjs";
import { inspect, tools, verifyTools, doctor } from "./doctor.mjs";
main(([action, name]) => {
  if (action === "detect") return inspect();
  check(
    ["init", "seed", "restore"].includes(action),
    "Use detect, init, seed or restore OWNER/REPO",
  );
  checkRoots();
  const url = remoteName(name);
  if (action !== "restore") {
    check(
      action === "seed" || !exists(join(root, ".git")),
      "Use restore in an existing companion repository. Choose an empty directory for init.",
    );
    const source = process.argv[1];
    const base = join(source, "../..");
    check(
      [
        "https://github.com/mkayander/huntscope.git",
        "https://github.com/mkayander/career-ops-data-template.git",
      ].includes(run("git", ["remote", "get-url", "origin"], base)),
      "Run init from a clean public installer checkout",
    );
    const paths = run("git", ["ls-files"], base).split("\n");
    check(
      paths.every((p) =>
        /^((scripts|test)\/[a-z.-]+\.mjs|README\.md|SETUP\.md|AGENTS\.md|CLAUDE\.md|\.gitignore|data\/(applications|pipeline)\.md)$/.test(
          p,
        ),
      ),
      "Unexpected template files",
    );
    check(
      !run("git", ["status", "--porcelain"], base),
      "Use an unmodified, pinned template",
    );
    const { readdirSync } = fs;
    const retry =
      action === "seed" && !!git("rev-list", "--all", "--max-count=1");
    const message = "Initialize empty Career Ops workspace";
    if (retry) {
      check(
        !git("status", "--porcelain") &&
          git("rev-list", "--parents", "-1", "HEAD") ===
            git("rev-parse", "HEAD") &&
          git("log", "-1", "--format=%B") === message,
        "Retry only an unchanged initial commit from this installer. Preserve local changes for review.",
      );
    } else {
      check(
        !readdirSync(root).filter((p) => p !== ".git").length &&
          (action !== "seed" || !git("ls-files")),
        "Choose an empty directory with no staged files",
      );
    }
    check(
      run("git", ["var", "GIT_AUTHOR_IDENT"]) &&
        run("git", ["var", "GIT_COMMITTER_IDENT"]),
      "Configure a Git identity for the first commit",
    );
    if (action === "init") {
      check(
        run("gh", [
          "api",
          "--hostname",
          "github.com",
          "user",
          "--jq",
          ".login",
        ]) === name.split("/")[0],
        "Select the expected GitHub account",
      );
      run("gh", ["repo", "create", name, "--private"], root, {
        env: { ...process.env, GH_HOST: "github.com" },
      });
      privateRepo(name);
      git("init", "-b", "main");
      git("remote", "add", "origin", url);
    }
    workspace(name);
    check(
      !git("ls-remote", "--heads", "origin"),
      "Use restore for an initialized repository",
    );
    check(
      git("symbolic-ref", "--short", "HEAD") === "main",
      "Use main for the initial branch",
    );
    if (!retry) {
      for (const p of paths) {
        const file = regular(root, p);
        mkdirSync(join(file, ".."), { recursive: true });
        writeFileSync(file, readFileSync(regular(base, p)), { flag: "wx" });
      }
      git("add", "--", ...paths);
      git("commit", "-m", message);
    }
    const commit = git("rev-parse", "HEAD");
    check(
      git("rev-parse", "HEAD^{tree}") ===
        run("git", ["rev-parse", "HEAD^{tree}"], base),
      "Unexpected starter content. Inspect before publishing.",
    );
    workspace(name);
    git("push", "--no-follow-tags", "origin", commit + ":refs/heads/main");
    check(
      git("ls-remote", "origin", "refs/heads/main").split(/\s/)[0] ===
        commit,
      "Initial push unconfirmed",
    );
    git("branch", "--set-upstream-to=origin/main", "main");
  }
  const branch = workspace(name);
  check(
    git("ls-remote", "origin", "refs/heads/" + branch),
    "Missing remote default branch. For an interrupted initial push, review the starter and retry seed.",
  );
  for (const p of trackers)
    check(
      exists(regular(root, p)),
      "Missing " + p + " — use a companion checkout",
    );
  check(
    !exists(join(root, ".career-ops-data")) &&
      !exists(join(root, "path-resolver.mjs")),
    "Resolve existing tooling or external data before continuing",
  );
  if (!exists(tools)) {
    run("git", [
      "clone",
      "--depth",
      "1",
      "--branch",
      "career-ops-v2.0.0",
      upstream,
      tools,
    ]);
    check(
      run("git", ["rev-parse", "HEAD"], tools) === pin,
      "Release SHA mismatch",
    );
    writeFileSync(join(tools, ".career-ops-data"), "..\n", { flag: "wx" });
  }
  verifyTools();
  if (
    !exists(join(tools, "node_modules")) ||
    !exists(join(tools, "node_modules", ".package-lock.json"))
  ) {
    run(
      "npm",
      ["install", "--ignore-scripts", "--no-audit", "--no-fund"],
      tools,
    );
  }
  for (const p of [
    "reports",
    "output",
    "config",
    "modes",
    "batch",
    "batch/tracker-additions",
  ]) {
    const path = join(root, p);
    if (!exists(path)) mkdirSync(path);
    check(lstatSync(path).isDirectory(), "Unexpected directory link at " + p);
  }
  return doctor(name);
});
