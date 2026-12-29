import fs from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync as write,
  readFileSync as read,
  symlinkSync,
  copyFileSync as copy,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const src = fileURLToPath(new URL("../", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "career-ops-test-"));
const bare = join(temp, "remote.git"),
  repo = "fixture/workspace",
  url = "https://github.com/" + repo + ".git";
const real = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
const env = {
  ...process.env,
  PATH: temp + ":" + process.env.PATH,
  FAKE_BARE: bare,
  REAL_GIT: real,
  GIT_AUTHOR_NAME: "Fixture",
  GIT_AUTHOR_EMAIL: "fixture@example.org",
  GIT_COMMITTER_NAME: "Fixture",
  GIT_COMMITTER_EMAIL: "fixture@example.org",
};
function shim(n, s) {
  write(join(temp, n), "#!/bin/sh\nset -eu\n" + s, { mode: 0o700 });
}
shim(
  "gh",
  `
[ -z "\${NO_AUTH:-}" ] || exit 1
case "$*" in
 *user*) echo fixture;;
 *repos/fixture/workspace*) echo "{\\"full_name\\":\\"fixture/workspace\\",\\"private\\":true,\\"visibility\\":\\"\${VISIBILITY:-private}\\",\\"default_branch\\":\\"main\\"}";;
 "repo create fixture/workspace --private") exit 0;;
 *) exit 2;;
esac`,
);
shim(
  "git",
  `
case "$1" in
 push|ls-remote)
 [ "$1" != push ] || [ -z "\${FAIL_PUSH:-}" ] || exit 1
 exec "$REAL_GIT" -c "url.$FAKE_BARE.insteadOf=${url}" "$@";;
 *) exec "$REAL_GIT" "$@";;
esac`,
);
const git = (cwd, ...args) =>
  execFileSync(real, args, { cwd, env, encoding: "utf8" }).trim();
git(temp, "init", "--bare", "-b", "main", bare);
function fresh(id) {
  const dir = join(temp, id);
  mkdirSync(dir);
  git(dir, "init", "-b", "main");
  git(dir, "remote", "add", "origin", url);
  mkdirSync(join(dir, "data"));
  for (const p of [".gitignore", "data/applications.md", "data/pipeline.md"])
    copy(join(src, p), join(dir, p));
  git(dir, "add", ".gitignore", "data");
  git(dir, "commit", "-m", "Empty");
  return dir;
}
function call(cwd, script, args, extra = {}, fail = false) {
  const r = spawnSync(
    process.execPath,
    [join(src, "scripts", script + ".mjs"), ...args],
    { cwd, env: { ...env, ...extra }, encoding: "utf8" },
  );
  assert.equal(r.status, fail ? 1 : 0, r.stdout + r.stderr);
  const obj = JSON.parse(fail ? r.stderr : r.stdout);
  if (fail) assert.equal(obj.ok, false);
  return obj;
}
test("rejects unknown visibility, wrong owner, push URL and overrides", () => {
  const dir = fresh("risk");
  for (const e of [{ VISIBILITY: "public" }, { NO_AUTH: "yes" }])
    call(dir, "sync", ["preview", repo], e, true);
  call(dir, "setup", ["restore", repo], { CAREER_OPS_TRACKER: "bad" }, true);
  call(dir, "sync", ["preview", "other/workspace"], {}, true);
  git(dir, "remote", "set-url", "--push", "origin", "https://example.org");
  call(dir, "sync", ["preview", repo], {}, true);
});
test("seed refuses a lookalike initial commit with different files", () => {
  const dir = fresh("lookalike");
  const empty = join(temp, "lookalike.git");
  git(temp, "init", "--bare", "-b", "main", empty);
  git(dir, "commit", "--amend", "-m", "Initialize empty Career Ops workspace");
  assert.match(
    call(dir, "setup", ["seed", repo], { FAKE_BARE: empty }, true).error,
    /Unexpected starter content/,
  );
  assert.equal(git(empty, "branch", "--list"), "");
});

test("privacy, changed preview, interrupted push, restore, branch and divergence", () => {
  const dir = fresh("a");
  git(dir, "push", bare, "main");
  const sync = (a, ...rest) => call(dir, "sync", [a, repo], ...rest);
  const file = join(dir, "data/applications.md");
  write(join(dir, "cv.md"), "secret material");
  write(file, "password=unsafe");
  sync("preview", {}, true);
  write(file, "Synthetic role");
  const approval = sync("preview").approval;
  write(file, "Changed");
  call(dir, "sync", ["save", repo, "--approve", approval], {}, true);
  git(dir, "add", "-f", "cv.md");
  sync("preview", {}, true);
  git(dir, "restore", "--staged", "cv.md");
  const save = (opts = {}, fail = false) =>
    call(
      dir,
      "sync",
      ["save", repo, "--approve", sync("preview").approval],
      opts,
      fail,
    );
  save({ FAIL_PUSH: "1" }, true);
  assert.equal(sync("status").state, "unconfirmed");
  const checkpoint = git(dir, "rev-parse", "HEAD");
  assert.equal(save().state, "default-branch-verified");
  assert.deepEqual(save().paths, []);
  assert.equal(git(bare, "rev-parse", "main"), checkpoint);
  const second = join(temp, "second");
  git(temp, "clone", "-q", bare, second);
  assert.equal(read(join(second, "data/applications.md"), "utf8"), "Changed");
  assert(!git(second, "ls-files").includes("cv.md"));
  git(dir, "switch", "-q", "-c", "review");
  write(file, "New branch");
  assert.equal(save().state, "branch-only-check-merge");
  git(dir, "switch", "-q", "main");
  symlinkSync("cv.md", join(dir, "portals.yml"));
  call(dir, "sync", ["preview", repo, "portals.yml"], {}, true);
  write(join(second, "data/pipeline.md"), "Other changes");
  git(second, "commit", "-am", "Elsewhere");
  git(second, "push", "origin", "main");
  sync("preview", {}, true);
});
test("migration preview, conflict, preservation, recovery and repeat", () => {
  const dir = fresh("b"),
    source = join(temp, "old");
  mkdirSync(source);
  mkdirSync(join(source, "data"));
  write(join(source, "path-resolver.mjs"), "");
  write(
    join(source, "doctor.mjs"),
    "console.log(JSON.stringify({data_root:process.env.CAREER_OPS_ROOT}))",
  );
  const p = "data/applications.md";
  write(join(source, p), "| 1 | Example |");
  const args = [repo, source];
  call(dir, "migrate", args, { CAREER_OPS_ROOT: "unexpected" }, true);
  const preview = call(dir, "migrate", args);
  assert.equal(preview.files[0].rows, 1);
  write(join(dir, p), "Conflict");
  call(dir, "migrate", args, {}, true);
  copy(join(src, p), join(dir, p));
  const result = call(dir, "migrate", [...args, "--apply", preview.approval]);
  for (const base of [dir, source, result.backup])
    assert.equal(read(join(base, p), "utf8"), "| 1 | Example |");
  assert.equal(call(dir, "migrate", args).state, "already-linked");
});

test(
  "interrupted initial push retries the original starter exactly once",
  { skip: !process.env.TEST_UPSTREAM },
  () => {
    const dir = join(temp, "retry");
    const freshBare = join(temp, "retry.git");
    git(temp, "init", "--bare", "-b", "main", freshBare);
    mkdirSync(dir);
    const opts = { FAKE_BARE: freshBare };
    const execute = (cwd, script, ...args) => call(cwd, script, args, opts);
    call(dir, "setup", ["init", repo], { ...opts, FAIL_PUSH: "1" }, true);
    const starter = git(dir, "rev-parse", "HEAD");
    assert.equal(git(freshBare, "branch", "--list"), "");
    assert.match(
      call(dir, "setup", ["restore", repo], opts, true).error,
      /retry seed/,
    );
    const tracker = join(dir, "data/applications.md");
    const original = read(tracker);
    write(tracker, "Synthetic edit");
    call(dir, "setup", ["seed", repo], opts, true);
    assert.equal(git(freshBare, "branch", "--list"), "");
    write(tracker, original);
    const installation = execute(dir, "setup", "seed", repo);
    assert.equal(git(freshBare, "rev-parse", "main"), starter);
    assert.equal(git(dir, "rev-parse", "@{u}"), starter);
    call(dir, "setup", ["seed", repo], opts, true);
    assert.equal(installation.storage, "ready");
    assert.equal(installation.onboardingNeeded, true);
  },
);

test(
  "real upstream import, two checkouts, pinned restore and second save",
  { skip: !process.env.TEST_UPSTREAM },
  () => {
    const dir = join(temp, "initial");
    const freshBare = join(temp, "initial.git");
    git(temp, "init", "--bare", "-b", "main", freshBare);
    mkdirSync(dir);
    const opts = { FAKE_BARE: freshBare };
    const execute = (cwd, script, ...args) => call(cwd, script, args, opts);
    const installation = execute(dir, "setup", "init", repo);
    assert.equal(installation.storage, "ready");
    assert.equal(installation.onboardingNeeded, true);
    const job = (where, id) => {
      const csv = join(temp, "jobs.csv");
      write(
        csv,
        "Company,Role,Status,Date,URL\nExample" +
          id +
          ",Designer,Applied,2026-03-01,https://example.org/" +
          id +
          "\n",
      );
      const tool = join(where, "career-ops");
      for (let n = 0; n < 2; n++)
        execFileSync(
          process.execPath,
          ["import-tracker.mjs", csv, "--confirm"],
          { cwd: tool, env },
        );
      const pipeline = join(where, "data/pipeline.md");
      write(
        pipeline,
        read(pipeline, "utf8").replace(
          "## Pending",
          "## Pending\n\nhttps://example.org/next" + id,
        ),
      );
      const plan = execute(where, "sync", "preview", repo);
      assert.equal(
        execute(where, "sync", "save", repo, "--approve", plan.approval).state,
        "default-branch-verified",
      );
    };
    job(dir, 1);
    const clone = join(temp, "restored");
    git(temp, "clone", "-q", freshBare, clone);
    git(clone, "remote", "set-url", "origin", url);
    for (let n = 0; n < 2; n++)
      assert.equal(execute(clone, "setup", "restore", repo).storage, "ready");
    for (const path of ["data/applications.md", "data/pipeline.md"])
      assert.deepEqual(read(join(dir, path)), read(join(clone, path)));
    job(clone, 2);
    assert.equal(
      read(join(clone, "data/applications.md"), "utf8").match(/Example[12]/g)
        .length,
      2,
    );
    console.log("Synthetic restored checkout", clone);
    const seed = join(temp, "cloud"),
      blank = join(temp, "cloud.git");
    git(temp, "init", "--bare", "-b", "main", blank);
    git(temp, "clone", "-q", blank, seed);
    git(seed, "remote", "set-url", "origin", url);
    const cloud = { FAKE_BARE: blank };
    assert.equal(call(seed, "setup", ["seed", repo], cloud).storage, "ready");
    const inline = join(dir, "career-ops");
    // Convert only the disposable checkout to a populated inline installation.
    const { renameSync } = fs;
    renameSync(join(inline, ".career-ops-data"), join(temp, "old-pointer"));
    copy(
      join(clone, "data/applications.md"),
      join(inline, "data/applications.md"),
    );
    const dry = call(seed, "migrate", [repo, inline], cloud);
    assert.equal(
      dry.files.find((f) => f.path === "data/applications.md").rows,
      2,
    );
    call(seed, "migrate", [repo, inline, "--apply", dry.approval], cloud);
    assert.equal(
      JSON.parse(
        execFileSync(process.execPath, ["doctor.mjs", "--json"], {
          cwd: inline,
          env,
        }),
      ).data_root,
      seed,
    );
    assert.deepEqual(
      read(join(seed, "data/applications.md")),
      read(join(clone, "data/applications.md")),
    );
    console.log("Synthetic migration", seed);
  },
);
