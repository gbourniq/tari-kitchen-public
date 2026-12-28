# Run your own copy

From an empty Cloudflare account to a live site, then how to look after it, as of release 7.

Vendors change their commands, screens, prices and limits. Read the linked official page before each part.

## 0. Before you start

**You need**

- A Cloudflare account. The app was built for the paid Workers plan; whether the free plan is enough is not established.
- An account on Anthropic's Claude Platform, for an API key.
- A domain you control, in the same Cloudflare account, for the live site.
- Node 24 or newer, Python 3 (for the scripts of `tools/`), `git`, a POSIX shell, and Google Chrome (or Playwright's Chromium) for the browser tests. `gh` if you keep the backup on GitHub.
- **A Mac with Xcode's `swift`** to go live with the script: `deploy.sh live` refuses without a green check in Apple's engine. On another system, take that one check out of `app/scripts/deploy.sh`, knowing what you lose.

**What you get**: two copies of the app, live and test, each with its own database and file store, and a third, empty database used only to prove a restore.

| | Live | Test | Restore |
|---|---|---|---|
| Worker | `tari-kitchen` | `tari-kitchen-test` | none, never deployed |
| D1 database | `tari-db` | `tari-db-test` | `tari-db-restore` |
| R2 bucket | `tari-files` | `tari-files-test` | none |
| Address | your domain | `workers.dev` | none |

The test copy is configured as a demo (`DEMO` set to `oui`).

**Secrets.** Keep every secret in a file outside the repository, readable by you alone. Never commit one, print one or paste one into a chat.

**Run every command from the repository's top.** `<WRANGLER>` means `app/node_modules/.bin/wrangler`. Placeholders are written `<LIKE_THIS>`.

## Try it on your own machine first

One script serves the whole site on your computer: a fresh local database, a full book of made-up recipes, a stand-in for the model. No account, no key, no cost.

```sh
npm ci --prefix app
sh app/scripts/showcase.sh
```

It prints the addresses to open and a made-up six-digit code, and stays up until Ctrl-C. Type the code at `/porte` to see the cook's side. The stand-in answers only scripted calls, so a message you type yourself gets a failure line: that is expected. The made-up photos are drawn with macOS's `sips`; on another system, put 18 pictures of your own in `app/e2e/showcase-photos/` (the script prints the names) or start it with `--empty`.

## 1. Code and configuration

```sh
git clone <YOUR_COPY_OF_THE_REPOSITORY>
npm ci --prefix app
app/node_modules/.bin/wrangler login
app/node_modules/.bin/wrangler whoami
```

Then make it yours:

| What | Where |
|---|---|
| Your domain, in the place of `your-domain.example` | everywhere it stands under `app/`: the configuration, the scripts, the redirect of `www`, the prompt, the tests. The command under this table does it |
| `<YOUR_CLOUDFLARE_ACCOUNT_ID>`, which `whoami` prints | [app/wrangler.jsonc](../app/wrangler.jsonc). Its three `database_id` values wait for section 2; the tests do not need them |
| `<YOUR_SUBDOMAIN>`, your `workers.dev` subdomain, shown in the Cloudflare dashboard | `TEST_ADDRESS` in [app/scripts/common.sh](../app/scripts/common.sh) |
| The builder's name. The chat tells the cook that « Guillaume » built the site, can read her messages and keeps a copy | `grep -rl Guillaume app --exclude-dir=node_modules`: put your own name, in the code and the tests alike |
| The spending limits and the dates of the raise, if yours differ | [app/wrangler.jsonc](../app/wrangler.jsonc) and the test that pins them, [test-node/shape.test.ts](../app/test-node/shape.test.ts) |

Two rows more, if your copy is for someone else to use:

- **The link « Pour les curieux »**, on the page about the agent, points at the author's repository. It is drawn only when the setting `PUBLIC_SOURCE` is exactly `oui`: set nothing, and there is no link. To show your own, change `SOURCE` in [agent-page.ts](../app/src/agent-page.ts) and `ADDRESS` in [agent-page.test.ts](../app/test/agent-page.test.ts), then put `PUBLIC_SOURCE` as the door code is put (section 5), with the value `oui`.
- **The site's name, « Chef Tari » and the drawings** are left out of the [licence](../LICENSE). `grep -rl Tari app --exclude-dir=node_modules` lists the files that say the name; the pictures are in `app/src/` `icons.ts`, `poses.ts`, `cook.ts`, `chef.ts`, `site-picture.ts` and `drawing-files.ts`.

Your domain, in every file at once:

```sh
grep -rl --exclude-dir=node_modules 'your-domain\.example' app | xargs perl -pi -e 's/your-domain\.example/<YOUR_DOMAIN>/g'
```

Keep the resource names: a test holds the configuration and the scripts to them.

Check that the gate is green before anything is deployed. The first command installs the browser of its tests, and is not needed where Google Chrome is installed. The second draws the made-up photos the tests send, on a Mac; elsewhere, see `AGENTS.md`, « Running the tests »:

```sh
PLAYWRIGHT_BROWSERS_PATH="$PWD/app/.wrangler/playwright-browsers" app/node_modules/.bin/playwright install chromium
sh app/scripts/showcase.sh --photos
sh app/scripts/gate.sh
```

## 2. The stores

First check that no resource of these names exists:

```sh
<WRANGLER> d1 list
<WRANGLER> r2 bucket list --jurisdiction eu
```

Create them in the EU jurisdiction:

```sh
<WRANGLER> d1 create tari-db --jurisdiction=eu
<WRANGLER> d1 create tari-db-test --jurisdiction=eu
<WRANGLER> d1 create tari-db-restore --jurisdiction=eu
<WRANGLER> r2 bucket create tari-files --jurisdiction eu
<WRANGLER> r2 bucket create tari-files-test --jurisdiction eu
```

Copy each database id into `app/wrangler.jsonc`. If `d1 create` offers to edit the configuration for you, decline and do it by hand. Read the lists back.

Pages: [D1 commands](https://developers.cloudflare.com/workers/wrangler/commands/d1/), [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/).

The Durable Object class is declared in the configuration and created by the first deploy. The Images binding needs no store.

## 3. First deploys

The configuration requires the API key secret in both copies and names the live custom domains. On an empty account neither exists yet. The original copy was brought up in this order:

1. For the first deploys only, leave `secrets.required` and `routes` out of your working copy.
2. Apply the migrations and deploy the test copy, then the live Worker with no address:

```sh
<WRANGLER> d1 migrations apply DB --env test --remote --config app/wrangler.jsonc
<WRANGLER> deploy --env test --config app/wrangler.jsonc
<WRANGLER> d1 migrations apply DB --remote --config app/wrangler.jsonc
<WRANGLER> deploy --config app/wrangler.jsonc
```

3. Make the owner's key of each copy (below), then put the secrets (sections 4 and 5).
4. Restore `secrets.required` and `routes`, commit, and deploy the normal way (section 7).

The shape test is red while those lines are out, which is why these first deploys are made by hand. The first `deploy.sh live` compares the news with a version that does not exist yet: give it the words `"rien pour elle"` as last argument. Whether its other checks pass on a copy that has never had a live address is not established; if one refuses, make that one deploy by hand as above.

### The owner's key

The state page, the export and the photos are read with a key that only the owner has, one for each copy. This makes 32 random bytes, writes the key to a file outside the repository, and prints its hash, not the key:

```sh
node -e "const c=require('crypto');const k=c.randomBytes(32).toString('base64url');require('fs').writeFileSync(process.argv[1],'OWNER_KEY='+k+'\n',{mode:0o600,flag:'wx'});console.log(c.createHash('sha256').update(k).digest('hex'))" <KEY_FILE>
```

The database holds the hash alone. The first line is the test copy's, the second live's:

```sh
<WRANGLER> d1 execute DB --env test --remote --config app/wrangler.jsonc --command "INSERT INTO access_key (sha256, who) VALUES ('<HASH_OF_THE_TEST_KEY>', 'lui')"
<WRANGLER> d1 execute DB --remote --config app/wrangler.jsonc --command "INSERT INTO access_key (sha256, who) VALUES ('<HASH_OF_THE_LIVE_KEY>', 'lui')"
```

The key is part of the address it is used on: `https://<ADDRESS>/o/<KEY>/sante` is the state page. Do not log or share those addresses. Live's page can be read only once live has its address (section 7).

## 4. The API key

1. In the Claude Console, make a workspace for this app and give it a monthly spend limit. Create the key inside that workspace. A key scoped to the whole organization needs a header that the app does not send. Read how limits apply, including what the default workspace may not count.
2. Write a file outside the repository, `<SECRETS_FILE>`, with one line:

```
ANTHROPIC_API_KEY=<YOUR_KEY>
```

3. Put it on both Workers, or a separate key on each:

```sh
<WRANGLER> secret bulk <SECRETS_FILE> --name tari-kitchen-test --config app/wrangler.jsonc
<WRANGLER> secret bulk <SECRETS_FILE> --name tari-kitchen --config app/wrangler.jsonc
<WRANGLER> secret list --name tari-kitchen --config app/wrangler.jsonc
```

A secret put makes a new Worker version. A plain variable with the same name as a secret gets in its way.

The app also has its own daily limit, set in the configuration as `DAILY_CAP_MICRO`, in millionths of a US dollar. A temporary raise is `DAILY_CAP_RAISED_MICRO` with its `_FROM` and `_TO` dates.

Pages: [API keys](https://platform.claude.com/docs/en/get-api-key), [workspaces](https://platform.claude.com/docs/en/manage-claude/workspaces), [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/).

## 5. The door code

The user signs in once per device with a six-digit code, kept as the Worker secret `HER_CODE`. Use a different code on each copy.

```sh
<WRANGLER> secret put HER_CODE --name tari-kitchen-test --config app/wrangler.jsonc
<WRANGLER> secret put HER_CODE --name tari-kitchen --config app/wrangler.jsonc
```

Type the code at the prompt. A deploy does not refuse when it is missing, so read `door` on the owner's state page (section 3) and try the live code once before anyone needs it.

How the door protects itself, as the code does it: a visitor has five tries in a quarter of an hour and ten a day, and all visitors together twenty a day; the addresses where the kitchen is opened have a count of their own; each try is counted before the comparison, which is in constant time; a cookie that is `HttpOnly`, `Secure`, `SameSite=Lax` and lasts 400 days. The limits are in [door-count.ts](../app/src/door-count.ts).

On a day when the visitors' tries are spent, a new phone cannot sign in until midnight, Paris time. The bot then offers the owner a button that makes a link; the owner's key can ask for one too:

```sh
curl -X POST https://<YOUR_DOMAIN>/o/<OWNER_KEY>/porte
```

The link works for 24 hours and five tries, and still asks for the code. The key is in the address: do not leave the command in a shared terminal or a log.

The test copy's door code, if you want the check scripts to use it, goes in a secrets file outside the repository as `HER_CODE=<SIX_DIGITS>`; put its path in `TEST_CODE_FILE`, in [common.sh](../app/scripts/common.sh). `turn-test.sh` and `webkit-check.sh` read it there.

## 6. The address

The live copy answers on two custom domains, your domain and `www`. The Worker redirects `www`. `workers.dev` is off for live (`workers_dev: false`) and on for test.

The domain must be a zone in the same account. Cloudflare creates the DNS records when the custom domains are deployed. After the deploy, check both names, and check `/robots.txt` and the `x-robots-tag` header if you care about search engines.

Pages: [custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/), [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/), [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/), [registering a domain](https://developers.cloudflare.com/registrar/get-started/register-domain/).

## 7. Later deploys

Always test first, then live, with the same commit.

```sh
sh app/scripts/gate.sh
git commit <FILES>
sh app/scripts/deploy.sh test
sh app/scripts/webkit-check.sh
sh app/scripts/deploy.sh live <COMMIT_SHA>
```

| Check | Test | Live |
|---|---|---|
| `app/` has no uncommitted change | yes | yes |
| The gate passed for this exact tree of `app/` | yes | yes |
| `HEAD` is the commit named | | yes |
| The test copy's `/health` shows the same commit | | yes |
| The Apple-engine check is on record for this commit | | yes |
| A new line of news for the user in [agent-words.ts](../app/src/agent-words.ts), or the words « rien pour elle » as last argument | | yes |
| No turn is running | yes | yes |

The script applies the database migrations, then deploys with the commit as a variable and in the version's message (`test-<sha>`, `live-<sha>`), then waits for `/health`. It never rolls back and never touches a secret.

Migrations only add. Old code must run against the new schema, because a rollback does not touch the database.

```sh
sh app/scripts/probe.sh test
sh app/scripts/probe.sh live
```

`/health` is open to anyone and shows four fields: environment, commit, schema version, and whether the database can be read.

The owner's state page, `GET /o/<OWNER_KEY>/sante`, adds the night of the last export, whether the key, the door and the bot are present, running turns and unseen alerts.

Before a release that has a migration, `sh app/scripts/earlier-version.sh <COMMIT_NOW_LIVE>` runs that version's own tests on the new schema.

## 8. Rollback and Time Travel

### Code

Roll back by hand in the dashboard: Workers & Pages, the Worker, Deployments, the version whose message is `live-<sha>`, Rollback.

- Never run `wrangler rollback` without a version id: it takes the previous upload, which may be a secret change.
- Never go back past the last time a secret was put. An older version has the older secret.
- A secret put is refused when the latest version is not the deployed one, as after a rollback.
- Cloudflare keeps a limited number of versions (100 when read) and refuses a rollback across a Durable Object class change or to a deleted bucket.

Pages: [rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/), [versions](https://developers.cloudflare.com/workers/versions-and-deployments/).

### Data

A code rollback leaves the data as it is. D1 Time Travel turns the database itself back, and loses everything written after that moment.

1. Count first what would be lost. This only reads:

```sh
sh app/scripts/since.sh <UTC_TIME>
```

2. Note the current bookmark, so that you can undo:

```sh
<WRANGLER> d1 time-travel info tari-db --config app/wrangler.jsonc
```

3. Find the bookmark of the moment you want, then restore:

```sh
<WRANGLER> d1 time-travel info tari-db --timestamp=<TIMESTAMP> --config app/wrangler.jsonc
<WRANGLER> d1 time-travel restore tari-db --bookmark=<BOOKMARK> --config app/wrangler.jsonc
```

4. If the code had added migrations since, apply them again.

Retention and restore limits are on [Cloudflare's page](https://developers.cloudflare.com/d1/reference/time-travel/) (30 days on the paid plan, 7 on the free one, when read). The bucket is not turned back.

## 9. The nightly export

Each copy writes an export each night at 02:00 UTC (cron `0 2 * * *`, which the test copy inherits) into its own bucket, under `exports/<night>/`. A new cron trigger can take up to 15 minutes to take effect ([Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)).

| File | Content |
|---|---|
| `tables/<table>.<part>.jsonl` | Every table but the door's three, one row per line, parts of about 4 MiB |
| `recettes/<slug or id>.md` | Each recipe as a file a person can read |
| `manifest.json` | Written last: each file's size and SHA-256, row counts, and the list of photos. No manifest means the night failed |

The owner's state page shows `last_export`.

The nights, the photos and the state page are read with the owner's key (section 3):

| Route | Gives |
|---|---|
| `GET /o/<key>/export/<night>/<file>` | One file of a night, `manifest.json` first |
| `GET /o/<key>/photo/<id>` | One photo as stored, originals included |
| `GET /o/<key>/sante` | The state of the site |
| `GET /o/<key>/problemes` | What did not work for the user |

A wrong key answers as a page that does not exist.

### Pulling it into your own private repository

Create a **private** repository, check that it is private, and clone it into a folder outside this code's folder:

```sh
gh repo create <BACKUP_REPO> --private
gh repo view <BACKUP_REPO> --json isPrivate
git clone <BACKUP_REPO_URL> <BACKUP_FOLDER>
```

Write that folder's path in [tools/backup.path](../tools/backup.path). [tools/pull.py](../tools/pull.py) copies a night into it; run it once a day after 02:00 UTC, with any scheduler, from the repository's top:

```sh
TARI_LIVE_ADDRESS=https://<YOUR_DOMAIN> TARI_OWNER_KEY_FILE=<KEY_FILE> TARI_BACKUP_REPO=<ACCOUNT>/<BACKUP_REPO> python3 tools/pull.py
```

What it does, and what any other script in its place must do:

1. Fetch `manifest.json` for the night. Stop if there is none.
2. Fetch each file it lists. Check size and SHA-256 before writing. Write to a temporary name, then rename.
3. Fetch each photo not yet held, by id, and check its SHA-256. A photo's `key` in the manifest is either `photos/<sha256>.jpg`, stored in the folder as `photos/<sha256>.jpg`, or `originals/<id>`, stored as `photos/originals/<id>`.
4. Leave photos marked `not_in_commit` out of the commit (they are over 45,000,000 bytes).
5. Keep `manifest.json`, `tables/` and `recettes/` at the folder's top, and make one commit a night, message `chore: night <YYYY-MM-DD>`.
6. Push only after `gh repo view --json isPrivate` says true and the remote is the one you expect.
7. Never delete, never print the key, follow no redirect, send its own `User-Agent` (`workers.dev` refuses some default ones).
8. If a photo fails, report failure, but still write the tables.

## 10. Restore

A backup counts once it has been restored. The script reads the backup's folder from [tools/backup.path](../tools/backup.path), as the pull does. Do not commit your own path if it is private.

```sh
sh app/scripts/restore.sh <NIGHT> local
sh app/scripts/restore.sh <NIGHT> restore
```

`local` builds a temporary local database and removes it afterwards. `restore` writes into `tari-db-restore`, which no Worker reads. The script:

- checks the manifest, every file and every photo before writing;
- refuses a target whose database id is live's or the test copy's, or that holds rows the night does not;
- applies the migrations, inserts each row with `INSERT OR IGNORE`, and reads every table back;
- can be run again after an interruption.

**Restoring into live is not built**: the script refuses it. To go back a short way, use Time Travel (section 8). To move to a new database after a loss, you would restore into an empty database and point the configuration at it; this path has not been written or tried.

## 11. Rotating the API key

1. Check that the site answers with the old key.
2. Create a new key in the same workspace.
3. Put it on the test copy (section 4). Run one turn and check its usage in the Console:

```sh
sh app/scripts/turn-test.sh
```

4. Put it on live. Send one message and check again.
5. **Disable** the old key, which can be undone. Delete it later.

The prints that tell the visitors of the door apart are made with this key ([visitor.ts](../app/src/visitor.ts)). So a new key starts every visitor's count of the day again, and an address where the kitchen is opened counts as a stranger's until the kitchen is next opened from it. Nobody is signed out.

A leaked key: disable it at once, read its usage, make a new one, then delete the old. A rollback to a version older than the rotation brings the old key back.

## 12. The Telegram bot (optional)

It tells the owner when something fails and carries a few buttons. Without it the site works.

1. Create a bot with BotFather.
2. Write four lines into a file outside the repository, `<BOT_FILE>`, readable by you alone. The secret and the path are random: `openssl rand -hex 32` makes one. The last line waits for step 4.

```
TELEGRAM_BOT_TOKEN=<TOKEN>
TELEGRAM_WEBHOOK_SECRET=<RANDOM>
TELEGRAM_WEBHOOK_PATH=<ANOTHER_RANDOM>
TELEGRAM_OWNER_ID=<YOUR_USER_ID>
```

3. Load the file in the shell you use for the next steps, and check the token. The address goes to curl on its standard input, so that no secret shows in the history or in the list of processes:

```sh
. <BOT_FILE>
curl -sS -K - <<END
url = "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getMe"
END
```

4. Open the bot, tap Start, and read your user id **before** any webhook is set. It is `message.from.id` in the answer; write it in `<BOT_FILE>` and load the file again.

```sh
curl -sS -K - <<END
url = "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getUpdates"
END
```

5. Put the four secrets on the test Worker:

```sh
<WRANGLER> secret bulk <BOT_FILE> --name tari-kitchen-test --config app/wrangler.jsonc
```

6. Check the refusals. A wrong path answers 404; the right path without Telegram's header answers 401:

```sh
curl -sS -o /dev/null -w '%{http_code}\n' -X POST https://<TEST_ADDRESS>/tg/wrong
curl -sS -o /dev/null -w '%{http_code}\n' -X POST -K - <<END
url = "https://<TEST_ADDRESS>/tg/$TELEGRAM_WEBHOOK_PATH"
END
```

7. Point the webhook at a copy, the test copy for a trial, and check it:

```sh
curl -sS -K - <<END
url = "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook"
data-urlencode = "url=https://<ADDRESS>/tg/$TELEGRAM_WEBHOOK_PATH"
data-urlencode = "secret_token=$TELEGRAM_WEBHOOK_SECRET"
data-urlencode = "allowed_updates=[\"message\",\"callback_query\"]"
data-urlencode = "drop_pending_updates=true"
END
curl -sS -K - <<END
url = "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getWebhookInfo"
END
```

8. Send yourself a button and tap it. The button is unknown to the site, which answers so and does nothing; ask `getWebhookInfo` again, and it shows no `last_error_message`:

```sh
curl -sS -K - <<END
url = "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/sendMessage"
data-urlencode = "chat_id=$TELEGRAM_OWNER_ID"
data-urlencode = "text=Test"
data-urlencode = "reply_markup={\"inline_keyboard\":[[{\"text\":\"Test\",\"callback_data\":\"test\"}]]}"
END
```

9. Put the same secrets on the live Worker (`--name tari-kitchen`), run step 7 again with the live address, and close that shell.

One bot has one webhook: live listens, the test copy only sends. To undo, call `deleteWebhook`. `TELL_HIM` in the configuration says what is sent: `oui` on live, `problème` on test.

Whether Cloudflare's browser check on `workers.dev` refuses Telegram's calls is not established; a custom domain follows your zone's settings.

Pages: [Bot API](https://core.telegram.org/bots/api), [Wrangler Worker commands](https://developers.cloudflare.com/workers/wrangler/commands/workers/).

## 13. A lost phone, or a key that leaked

A sign-in lasts 400 days, and a new code signs nobody out. If the code itself may be known, change it first (section 5). Then find the sign-in and end it:

```sh
<WRANGLER> d1 execute DB --remote --config app/wrangler.jsonc --command "SELECT id, device, at FROM session WHERE revoked_at IS NULL ORDER BY at"
<WRANGLER> d1 execute DB --remote --config app/wrangler.jsonc --command "UPDATE session SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = '<SESSION_ID>' AND revoked_at IS NULL"
```

An owner's key ends the same way, by its hash. Then make another (section 3):

```sh
<WRANGLER> d1 execute DB --remote --config app/wrangler.jsonc --command "UPDATE access_key SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE sha256 = '<HASH>' AND revoked_at IS NULL"
```

The database refuses to delete either row, and to undo this. Turning the database back (section 8) to a moment before it does undo it: end the sign-in again.

## 14. Wishes

The chat keeps what the user wishes for on the site. Building it is the work of a coding agent on the owner's computer, and that runner is not in this copy. Without one nothing breaks: a wish waits, and the bot tells the owner once after three days. Read the wishes in the database and build them yourself, or write a runner: its whole contract is at the top of [wishes.ts](../app/src/wishes.ts).

```sh
<WRANGLER> d1 execute DB --remote --config app/wrangler.jsonc --command "SELECT id, text, summary, at FROM wish ORDER BY at"
```

## 15. What the app stores

Tell the person who uses it. The app stores their messages, their photos, their memories, their taps and errors, in your database and bucket, and in your backup. A public page that anyone reads leaves a row too: its address and the name the browser gives itself, one a minute for a page at most, kept for good. The page they can open about the agent says that the builder can read them. Photos they send have their tag blocks, location included, removed before storage when the phone redraws them; a photo sent as an original is stored as sent and never served.

## 16. After each part, check

| After | Check | Expect |
|---|---|---|
| Stores | `d1 list`, `r2 bucket list --jurisdiction eu` | Three databases, two buckets, ids in the configuration |
| First deploy | `/health` on both copies | `env` right, schema number present |
| Secrets | `secret list`, the test copy's state page | `key` and `door` present |
| Address | Both domain names | The site, and `www` redirected |
| First sign-in | The live code, once | Still signed in after closing the browser |
| First turn | One message on the test copy | A reply, and usage visible in the Console |
| First night | the owner's state page | `last_export` is that date |
| First pull | The backup repository | One commit, repository private |
| First restore | `restore.sh <NIGHT> local` | Every table reads back equal |

## 17. When something refuses

| Sign | Meaning | Do |
|---|---|---|
| `gate: red <step>` | A check failed | Fix it; never deploy around it |
| The deploy says the tree is not on record | `app/` changed since the gate passed | Run the gate again, then commit |
| The deploy says a turn is running | A message is being answered | Wait up to five minutes |
| A live deploy asks for a line of news | The release says nothing to the user | Add the line, or pass « rien pour elle » if nothing changes for them |
| « Secret edit failed » | The latest version is not the deployed one, as after a rollback | Deploy the version you mean to keep, then put the secret |
| Error 1010 from `workers.dev` | A default user agent was refused | Send your own `User-Agent` |
| No export after the first night | The cron trigger had not propagated, or the export failed | Look for `exports/<night>/started.json` without a manifest, and for an alert on the owner's state page |
| The restore refuses the target | It holds rows the night lacks, or has live's or test's id | Use an empty restore database |

A night runs once: if `started.json` exists, a second run that night writes nothing, even after a failure. The next night starts afresh.
