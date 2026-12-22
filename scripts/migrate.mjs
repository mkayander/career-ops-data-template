import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  realpathSync,
  lstatSync,
  readdirSync,
} from "node:fs";
import { join, dirname, relative, isAbsolute, resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import {
  check,
  checkRoots,
  exists,
  main,
  optional,
  regular,
  root,
  run,
  trackers,
  workspace,
} from "./common.mjs";
const seeds = {
  "data/applications.md":
    "# Applications\n\n| # | Date | Company | Via | Role | Location | Score | Status | PDF | Report | Notes | URL |\n|---|------|---------|-----|------|----------|-------|--------|-----|--------|-------|-----|\n",
  "data/pipeline.md": "# Pipeline\n\n## Pending\n\n## Processed\n",
};
const hash = (data) => createHash("sha256").update(data).digest("hex");
function separate(a, b) {
  const rel = relative(a, b);
  return isAbsolute(rel) || rel === ".." || rel.startsWith(".." + sep);
}
function inventory(dir, sub) {
  const path = join(dir, sub);
  if (!exists(path)) return [];
  check(
    lstatSync(path).isDirectory(),
    "Refusing linked or non-directory path " + sub,
  );
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const p = sub + "/" + entry.name;
    if (entry.isDirectory()) return inventory(dir, p);
    check(entry.isFile(), "Refusing special file " + p);
    return [p];
  });
}
main(
  ([name, source], { apply }) => {
    workspace(name);
    checkRoots();
    check(source, "Supply the trusted inline Career Ops tooling directory");
    const from = realpathSync(source);
    check(
      separate(from, root) && separate(root, from),
      "Choose separate directories",
    );
    check(
      exists(regular(from, "path-resolver.mjs")),
      "Expected a Career Ops installation",
    );
    const marker = regular(from, ".career-ops-data");
    if (exists(marker)) {
      check(
        realpathSync(resolve(from, readFileSync(marker, "utf8").trim())) ===
          root,
        "Existing data pointer. Attach that data directory instead.",
      );
      return { state: "already-linked", root };
    }
    for (const base of [root, from]) {
      const env = regular(base, ".env");
      if (exists(env))
        check(
          !/^\s*(?:export\s+)?CAREER_OPS_/m.test(readFileSync(env, "utf8")),
          "Resolve .env overrides before migration",
        );
    }
    const entries = [
      ...new Set([
        ...trackers,
        ...optional,
        "voice-dna.md",
        "config/benchmarks.yml",
        "modes/_brief.md",
        ...[
          "data",
          "reports",
          "output",
          "writing-samples",
          "interview-prep",
          "documents",
          "batch/tracker-additions",
          "jds",
        ].flatMap((p) => inventory(from, p)),
      ]),
    ];
    const files = [];
    for (const p of entries.sort()) {
      const src = regular(from, p);
      if (!exists(src)) continue;
      const target = regular(root, p);
      const content = readFileSync(src);
      const original = exists(target) ? readFileSync(target) : null;
      if (original && !original.equals(content))
        check(seeds[p] === original.toString(), "Conflicting destination " + p);
      files.push({
        path: p,
        hash: hash(content),
        before: original ? hash(original) : null,
        rows: trackers.includes(p)
          ? content
              .toString()
              .split("\n")
              .filter((l) => /^\|\s*\d+\s*\||^(- |https?:)/.test(l)).length
          : undefined,
      });
    }
    check(
      files.some((f) => trackers.includes(f.path)),
      "No standard inline tracker or pipeline found",
    );
    const id = hash(JSON.stringify([name, root, from, files]));
    const backup = join(dirname(root), ".career-ops-backup-" + id.slice(0, 16));
    const preview = {
      from,
      root,
      backup,
      files: files.map(({ path, rows }) => ({ path, rows })),
      excluded: "Other source files stay in place. No upload.",
      approval: id,
    };
    if (!apply) return preview;
    check(id === apply, "Preview again before applying");
    mkdirSync(backup, { mode: 0o700 });
    for (const { path: p, hash: digest, before } of files) {
      const bytes = readFileSync(regular(from, p));
      check(hash(bytes) === digest, "Source changed");
      const f = join(backup, p);
      mkdirSync(dirname(f), { recursive: true });
      writeFileSync(f, bytes, { flag: "wx", mode: 0o600 });
      check(hash(readFileSync(f)) === digest, "Backup verification failed");
      const dest = regular(root, p);
      if (before === digest) continue;
      if (before)
        check(hash(readFileSync(dest)) === before, "Destination changed");
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, bytes, { flag: before ? "w" : "wx", mode: 0o600 });
    }
    for (const { path: p, hash: digest } of files)
      check(
        hash(readFileSync(regular(root, p))) === digest &&
          hash(readFileSync(regular(from, p))) === digest,
        "Verify local copies before retrying",
      );
    const state = JSON.parse(
      run(process.execPath, ["doctor.mjs", "--json"], from, {
        env: { ...process.env, CAREER_OPS_ROOT: root },
      }),
    );
    check(
      realpathSync(state.data_root) === root,
      "Upstream verification failed",
    );
    writeFileSync(marker, relative(from, root) + "\n", { flag: "wx" });
    return { ...preview, state: "linked-locally" };
  },
  { apply: { type: "string" } },
);
