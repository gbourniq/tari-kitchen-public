# tools/ — the project's own Python tools

*Scripts run from the repository's top, beside the app, as of release 7. Python 3, standard library only.*

None of them runs as part of the site. Addresses, key files and account names come from the environment. No secret is written in any of them.

| Script | What it does | What it needs |
|---|---|---|
| `testrun.py` | Runs `wrangler dev --local --env test` with the Claude API key read from a file: the paid conversation trial, on a local database. Refuses any other target and any uncommitted `app/`. `--selftest` | `TARI_ANTHROPIC_KEY_FILE`, `app/node_modules`, git |
| `clean_test.py` | Puts the test copy's database back with D1 Time Travel: a proven save first, then a restore to an instant, or back to a noted demo baseline with the sign-ins kept. Bound to `tari-db-test` alone. `selftest` | a Cloudflare sign-in for Wrangler, `app/node_modules`, `TARI_TEST_DB_ID`; optional `TARI_SAVES_DIR` |
| `films.py` | Puts the films of « Mes vidéos » in a copy's bucket with no release, or takes one off the list. Live only after the test copy shows the same films. Deletes nothing. `selftest` | Node, a Cloudflare sign-in for Wrangler, `app/node_modules`, a folder of films |
| `photo_out.py` | Lists the last photos of the cook's chat; takes one out of it or puts it back, under the owner's key. Nothing is deleted. `--selftest` | `TARI_LIVE_ADDRESS` or `TARI_TEST_ADDRESS`; `TARI_OWNER_KEY_FILE` or `TARI_TEST_OWNER_KEY_FILE` (or `--file`) |
| `pull.py` | Copies last night's export into a private backup repository: every hash checked, one commit a night, pushed only if the remote reads back as private | `TARI_LIVE_ADDRESS`, `TARI_OWNER_KEY_FILE`, `TARI_BACKUP_REPO`, `backup.path`, git, `gh` |
| `backup.path` | One line: the folder the backup is written into, outside this repository | your own path in place of the placeholder |

A key file is a secrets file outside the repository, with one `NAME=value` line: `ANTHROPIC_API_KEY` for `testrun.py`, `OWNER_KEY` for the others.

The design of the export, the restore and the demo is in [design/architecture.md](../design/architecture.md). The app's commands are in [app/README.md](../app/README.md).
