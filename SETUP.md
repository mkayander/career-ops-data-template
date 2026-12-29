# Set up a private Career Ops workspace

Use this guide with an agent that can run Git, Node 24, npm and GitHub CLI. Only run code from the reviewed revision in the user's prompt. No global installation is needed. Use a trusted POSIX directory. Keep an existing Career Ops workspace intact.

## 1. Get the exact installer

Let REV be the full 40-character commit in the guide URL. If raw GitHub is inaccessible, use the same commit in Git. From a new, empty scratch folder run the following, substituting the actual hash for REV. Do not mix the public checkout with the private workspace.

```sh
git clone --no-checkout --single-branch --branch main https://github.com/mkayander/career-ops-data-template.git installer
git -C installer checkout --detach REV
git -C installer rev-parse HEAD
```

Check exact equality before running scripts. If the commit is unavailable or the checkout is dirty, stop. Set S to the absolute path of installer/scripts. Run the scripts by absolute path with the working directory set to the user's intended workspace. In commands below replace OWNER/REPO with the confirmed case-sensitive destination.

```sh
node "$S/setup.mjs" detect
```

Check for an existing installation, tracker, overrides and personal files. Ask which workspace to use only when ambiguous. Never request tokens in chat. If authentication is missing, have the user authenticate GitHub CLI locally and configure Git HTTPS access and a Git commit identity. In restricted environments report the missing capability and preserve progress. Never expose private data to a public remote.

## 2. Choose one path

- **Fresh.** In an empty directory outside the installer, run `node "$S/setup.mjs" init OWNER/REPO`. Confirm creation before running init. Default to the user's authenticated personal account and an unused career-ops-data name. The initial push contains only clean starter files. Never overwrite an existing destination.
- **Cloud agent needs a repo first.** Use [Create private workspace](https://github.com/mkayander/career-ops-data-template/generate). Select **Private** before creating it. Verify the destination and visibility, open the generated repository in the agent and follow **Returning** below with the same prompt. If the user already has an empty private checkout on an unborn main branch, use `node "$S/setup.mjs" seed OWNER/REPO` there instead. Never seed a generated repository.
- **Returning or generated from a template.** Clone the trusted private companion or use its existing checkout. Verify local changes and the intended branch before updating. Fast-forward only when safe. Run `node "$S/setup.mjs" restore OWNER/REPO`. Rerunning restores missing tools. If a tooling checkout is modified or incompatible, preserve it for review before replacing it.
- **Existing inline installation.** For viewing only, open the folder directly. For persistence first initialize a separate private companion and follow Migration below before personalization. If the old checkout already points to an external root, use that existing workspace or stop for review. Do not create a second tracker silently.

If the first push was interrupted, check the private remote before retrying. If main already contains the expected commit, use restore. If the remote has no branches, review the local starter and rerun `node "$S/setup.mjs" seed OWNER/REPO` with the same installer. It accepts an unchanged initial starter commit without creating another repository or commit. Preserve any unexpected local changes for review.

Verify `node "$S/doctor.mjs" OWNER/REPO`. Require storage ready and the expected data root. The tooling is Career Ops v2.0.0 at 540be9dd85a55de85a0855c60cbfeefb35552bab. npm resolves its dependencies at installation. Missing profile fields are normal on first use. Follow career-ops/AGENTS.md and upstream onboarding from inside career-ops/. Install browser dependencies only when required. Never submit an application as part of setup.

## 3. Preview and save

From the private root run `node "$S/sync.mjs" preview OWNER/REPO`. To persist additional data append exact paths to both preview and save. Options include cv.md, config/profile.yml, config/cv-facts.json, modes/_profile.md, modes/_custom.md, portals.yml, article-digest.md, data/status-log.tsv and individual reports/NAME.md. Other files stay local. Keep credentials, contacts, references, private third-party information, generated PDFs, databases and cookies out of commits. Never stage everything.

Show destination, branch, included and excluded paths, and persistence risks. Ask for explicit approval before uploading personal files. Only after approval run `node "$S/sync.mjs" save OWNER/REPO --approve DIGEST` using the exact preview approval and same optional paths. Run `node "$S/sync.mjs" status OWNER/REPO`. A digest binds the reviewed snapshot. It does not grant consent. If an upload failed, preview again and retry the unchanged commit. On divergence, staged changes or unexpected history stop and reconcile manually without force. A branch-only save needs an authorized merge. Ignored files may be absent from Git status. Never call unsynchronized changes backed up.

Report the local path, remote branch, verified commit and any missing steps. Open the private parent folder at https://huntscope.vercel.app or authorize only that repository in the read-only GitHub App. Verify tracker contents. For future sessions open the private checkout and ask the agent to restore the workspace.

## Migration

Stop concurrent writers. From the private workspace run `node "$S/migrate.mjs" OWNER/REPO /absolute/trusted/old-checkout`. Review row counts, paths, excluded files and the sibling backup location. Local copies can include sensitive contacts and output. Use a protected directory outside cloud sync. Resolve overrides or conflicting files first. Confirm the local move separately from any upload. Repeat with `--apply DIGEST` using the new preview digest. The original files stay in place. The command verifies file hashes and upstream data resolution before writing the old checkout's marker. Check the original tool's doctor, the new doctor and the Huntscope dashboard. Only then preview a separate save.

For rollback, pause writes, preserve newer changes, verify the newly created .career-ops-data marker still points to this destination and rename only that marker out of the way. Check the original files against the backup and rerun the original doctor. On interruption inspect the backup and both copies before retrying. Do not delete either workspace.
