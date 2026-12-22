import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  allowed,
  check,
  exists,
  git,
  main,
  optional,
  regular,
  root,
  trackers,
  workspace,
} from "./common.mjs";

const list = (s) => s.split("\0").filter(Boolean);
function review(path, data) {
  check(allowed(path), "File outside persistence policy");
  check(
    !/\0|-----BEGIN [^\n]*PRIVATE KEY|\b(?:gh[pousr]_|github_pat_|sk-|AKIA|xox[baprs]-)[\w-]{12,}|(?:password|access[_-]?token|api[_-]?key|client[_-]?secret)\s*[:=]\s*\S+|https?:\/\/[^/\s]+:[^/\s]+@/i.test(
      data,
    ),
    "Possible secret or binary in " + path,
  );
}
function remote(branch) {
  const rev = git("ls-remote", "origin", "refs/heads/" + branch);
  return rev.split(/\s/)[0] || null;
}
function auditTree(ref, paths) {
  for (const path of paths) {
    check(
      allowed(path) && /^100644 blob /.test(git("ls-tree", ref, "--", path)),
      "Unexpected outgoing file or mode",
    );
    review(path, git("show", ref + ":" + path));
  }
}
main(
  ([action, name, ...files], { approve }) => {
    check(
      ["status", "preview", "save"].includes(action),
      "Use status, preview or save",
    );
    const base = workspace(name);
    const branch = git("symbolic-ref", "--short", "HEAD");
    check(
      !branch.startsWith("-") && base,
      "Expected named branch and initialized remote",
    );
    const head = git("rev-parse", "HEAD");
    const tip = remote(branch),
      target = remote(base);
    check(target, "Missing remote default branch");
    const changes = git("status", "--porcelain", "-z");
    const status = {
      repository: name,
      branch,
      head,
      remote: tip,
      defaultBranch: base,
      defaultSHA: target,
      localEdits: Boolean(changes),
      state:
        head === target
          ? "default-branch-verified"
          : head === tip
            ? "branch-only-check-merge"
            : "unconfirmed",
    };
    if (action === "status") return status;
    check(
      !git("diff", "--cached", "--name-only") && !git("ls-files", "-u"),
      "Review existing staged changes first",
    );
    const parent = tip || target;
    // A retry can only publish one exact checkpoint created here.
    const retry = parent !== head;
    if (retry)
      check(
        git("rev-list", "--parents", "-1", head) === head + " " + parent &&
          git("log", "-1", "--format=%s") === "Save approved Career Ops files",
        "Remote diverged or unrelated local commits. Reconcile manually without force.",
      );
    const selection = [...new Set([...trackers, ...files])].sort();
    const pending = [];
    if (retry) {
      pending.push(
        ...list(git("diff", "--no-renames", "--name-only", "-z", parent, head)),
      );
      check(
        pending.every((p) => selection.includes(p)),
        "Outgoing commit includes unapproved paths",
      );
      auditTree(head, pending);
    }
    const hashes = {};
    for (const p of selection) {
      check(allowed(p), "Unsupported selection. Pass explicit optional paths.");
      const content = readFileSync(regular(root, p));
      review(p, content.toString());
      const hash = git("hash-object", "--no-filters", "--", p);
      const old = git("ls-tree", head, "--", p).split(/\s/)[2];
      if (hash !== old) hashes[p] = hash;
    }
    const changed = Object.keys(hashes);
    check(
      !retry || !changed.length,
      "Resolve unpushed checkpoint before making further changes",
    );
    const paths = retry ? pending : changed;
    const excluded = optional.filter(
      (p) => !selection.includes(p) && exists(p),
    );
    if (!selection.some((p) => p.startsWith("reports/")) && exists("reports"))
      excluded.push("reports/");
    const digest = createHash("sha256")
      .update(
        JSON.stringify([name, branch, head, parent, target, paths, hashes]),
      )
      .digest("hex");
    const preview = {
      ...status,
      paths,
      excluded,
      otherFiles: "All unlisted files remain local or unchanged on the remote",
      approval: digest,
    };
    if (action === "preview" || !paths.length) return preview;
    check(
      approve === digest,
      "Run preview and confirm this exact snapshot before saving",
    );
    if (!retry) {
      git("add", "-f", "--", ...paths);
      const staged = list(git("diff", "--cached", "--name-only", "-z")).sort();
      check(
        JSON.stringify(staged) === JSON.stringify(paths),
        "Unexpected staged changes. Inspect the index.",
      );
      const tree = git("write-tree");
      auditTree(tree, paths);
      for (const p of paths)
        check(
          git("rev-parse", tree + ":" + p) === hashes[p],
          "Staged content differs from preview. Review Git filters and line endings.",
        );
      git("commit", "-m", "Save approved Career Ops files");
      check(
        git("rev-parse", "HEAD^{tree}") === tree &&
          git("rev-list", "--parents", "-1", "HEAD")
            .split(" ")
            .slice(1)
            .join(" ") === head,
        "Unexpected commit. Inspect locally.",
      );
    }
    const commit = git("rev-parse", "HEAD");
    check(
      workspace(name) === base &&
        remote(branch) === tip &&
        remote(base) === target,
      "Remote changed. Inspect before retrying.",
    );
    git("push", "--no-follow-tags", "origin", commit + ":refs/heads/" + branch);
    check(remote(branch) === commit, "Remote save unconfirmed. Run status.");
    return {
      repository: name,
      branch,
      commit,
      paths,
      state:
        remote(base) === commit
          ? "default-branch-verified"
          : "branch-only-check-merge",
    };
  },
  { approve: { type: "string" } },
);
