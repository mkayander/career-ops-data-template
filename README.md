# Career Ops data workspace

Start at [Huntscope](https://huntscope.vercel.app) and copy the setup prompt into a coding agent, or read [SETUP.md](SETUP.md). The public starter is empty. **Never add your personal files to the public checkout or a fork.** Your working copy belongs in its own private repository.

This companion uses the native [Career Ops data directory](https://github.com/career-ops-hq/career-ops/blob/540be9dd85a55de85a0855c60cbfeefb35552bab/DATA_CONTRACT.md). The tool checkout is replaceable. The parent holds the workspace. Open that parent folder in Huntscope, or connect just the private repository for read-only access through the Huntscope server.

## Daily use

Run your agent from the private workspace. Read AGENTS.md. Run upstream commands inside career-ops/. At session end, review the changed paths and confirm a save. GitHub only receives committed and pushed files. Untouched local files, ignored files and pending branch changes do not appear in the default branch dashboard.

The helper saves the tracker and pipeline by default. To resume personalization on another machine explicitly select the CV, profile, modes and portals you need. Private Git history retains earlier versions. Remove secrets and third-party information from documents before uploading. Pattern checks cannot identify all private content. An agent may transmit files it reads to its provider. Keep a separate protected backup of files you choose to keep off GitHub.

## Development

Use Node 24, Git, npm and authenticated GitHub CLI on a POSIX host. Run `node --test test/*.mjs`. For the network integration suite, run `TEST_UPSTREAM=1 node --test test/*.mjs` from the clean public installer checkout. Tests use disposable Git remotes and simulated GitHub responses. The integration case also downloads the real upstream release and dependencies. See SETUP.md for recovery and migration.

If your agent requires a repository, [create a workspace from the template](https://github.com/mkayander/career-ops-data-template/generate), choose **Private**, then paste the Huntscope prompt in its checkout. Skip creation if you already have a workspace.
