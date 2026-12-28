<!-- public edition: written by rule from the working copy; never edit by hand -->
# Telegram: a bot of this project's own, sent to from the Worker

*Public edition — rewritten by rule from the private working copy: the owner's own words, people, money, machines, accounts and private paths are taken out; « $N » stands for an amount left out. See `AGENTS.md` at the root, « How to read the generated documents ».*

*What Telegram's and Cloudflare's official pages say about creating a bot, its token and price, `sendMessage`, finding the owner's chat_id, limits, notifications and privacy — the facts the alertes (`design/architecture.md` §15) rest on. Read on 2026-12-21 (Bot API 10.5), no bot created, no call to Telegram's API; checked by the verifier (facts lens) the same day, its six corrections and two downgrades applied.*

## Facts

| Fact | Source | Read on | Verified |
|---|---|---|---|
| A bot is created with `/newbot`: « @BotFather will ask you for a name and username, then generate an authentication token for your new bot. » | https://core.telegram.org/bots/features | 2026-12-21 | yes (2026-12-21) |
| The username: « Usernames are 5-32 characters long and not case sensitive – but may only include Latin characters, numbers, and underscores. Your bot's username must end in 'bot’ »; « the username cannot be changed later – so choose it carefully. » | https://core.telegram.org/bots/features | 2026-12-21 | yes (2026-12-21) |
| The token « is required to authorize the bot and send requests to the Bot API »; the pages give three examples (e.g. `110201543:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw`): digits, a colon, then letters, digits, `_` and `-` — a shape read off the examples, no format is stated | https://core.telegram.org/bots/features · https://core.telegram.org/bots/api · https://core.telegram.org/bots/tutorial | 2026-12-21 | corrected (2026-12-21) |
| The token « can be used by anyone to control your bot ». | https://core.telegram.org/bots/features · https://core.telegram.org/bots/tutorial | 2026-12-21 | yes (2026-12-21) |
| « If your existing token is compromised or you lost it for some reason, use the /token command to generate a new one. » Whether the old one stops at once is not stated. | https://core.telegram.org/bots/features | 2026-12-21 | yes (2026-12-21) |
| `/deletebot`: « delete your bot and free its username. Cannot be undone. » | https://core.telegram.org/bots/features | 2026-12-21 | yes (2026-12-21) |
| `getMe`: « A simple method for testing your bot's authentication token. Requires no parameters. » | https://core.telegram.org/bots/api | 2026-12-21 | yes (2026-12-21) |
| The platform « is free for both users and developers »; « By default, bots are able to message their users at no cost » | https://core.telegram.org/bots · https://core.telegram.org/bots/faq | 2026-12-21 | yes (2026-12-21) |
| Paid broadcasts: above 30 messages a second, 0.1 Stars a message, needing « at least 100,000 Stars on its balance and at least 100,000 monthly active users »; `sendMessage`'s `allow_paid_broadcast` is the parameter that charges — the Worker never sets it | https://core.telegram.org/bots/faq · https://core.telegram.org/bots/api | 2026-12-21 | corrected (2026-12-21) |
| Every call is `https://api.telegram.org/bot<token>/METHOD_NAME` over HTTPS; GET and POST both accepted; parameters as query string, form-urlencoded, `application/json` or multipart | https://core.telegram.org/bots/api | 2026-12-21 | yes (2026-12-21) |
| Every answer has a boolean `ok`; on failure a `description`, and « An Integer 'error_code' field is also returned, but its contents are subject to change in the future. » | https://core.telegram.org/bots/api | 2026-12-21 | yes (2026-12-21) |
| `sendMessage`: `chat_id` « Integer or String »; `text` « 1-4096 characters after entities parsing » | https://core.telegram.org/bots/api | 2026-12-21 | yes (2026-12-21) |
| `parse_mode`: `MarkdownV2`, `HTML`, and `Markdown`, « a legacy mode »; HTML needs `<`, `>`, `&` escaped, MarkdownV2 eighteen characters. That text sent with no `parse_mode` is unformatted and needs no escaping is not stated on a page — settled by a test alert carrying `<`, `&`, `_` and `.` | https://core.telegram.org/bots/api | 2026-12-21 | corrected (2026-12-21) |
| … Each bot has a link « that opens a conversation with it » (`t.me/<username>`) | https://core.telegram.org/bots · https://core.telegram.org/bots/features | 2026-12-21 | yes (2026-12-21) |
| `getUpdates` and a webhook are « two mutually exclusive ways of receiving updates »; updates « will not be kept longer than 24 hours »; `getUpdates` « will not work if an outgoing webhook is set up » | https://core.telegram.org/bots/api | 2026-12-21 | yes (2026-12-21) |
| A chat's `id` « has at most 52 significant bits, so a signed 64-bit integer or double-precision float type is safe » | https://core.telegram.org/bots/api | 2026-12-21 | yes (2026-12-21) |
| … Over a limit the error may carry `retry_after`, « the number of seconds left to wait » | https://core.telegram.org/bots/faq · https://core.telegram.org/bots/api | 2026-12-21 | yes (2026-12-21) |
| « All limits may be subject to change in the future » | https://core.telegram.org/bots/features | 2026-12-21 | yes (2026-12-21) |
| `disable_notification`: « Sends the message silently. Users will receive a notification with no sound. » — left out, a message is sent with a normal notification | https://core.telegram.org/bots/api | 2026-12-21 | yes (2026-12-21) |
| What a bot receives: « your screen name, username and profile picture(s) », and « Bots will obviously get your messages when you send them something. » | https://telegram.org/privacy | 2026-12-21 | yes (2026-12-21) |
| « People can search for your bot’s username or start a chat via its unique t.me/bot_username link » — anyone who finds the username can message it | https://core.telegram.org/bots | 2026-12-21 | yes (2026-12-21) |
| `/setjoingroups` toggles « whether your bot can be added to groups or not » | https://core.telegram.org/bots/features | 2026-12-21 | yes (2026-12-21) |
| A bot must be bound by a privacy policy; Telegram's Standard Privacy Policy applies by default to one that gives none, and it is « solely your responsibility » that it fits the bot | https://telegram.org/tos/bot-developers | 2026-12-21 | corrected (2026-12-21) |
| A Worker's global `fetch` makes outbound requests; Cloudflare blocks private, loopback and link-local IP literals, and hostnames resolving to private or reserved ranges (530) or to Cloudflare-owned IPs (409). No page names api.telegram.org: that nothing blocks it is settled by a test alert | https://developers.cloudflare.com/workers/runtime-apis/fetch/ | 2026-12-21 | corrected (2026-12-21) |
| `redirect: 'error'` becomes `fetch`'s default « for compatibility dates on or after 2026-12-22 » | https://developers.cloudflare.com/workers/runtime-apis/fetch/ | 2026-12-21 | yes (2026-12-21) |
| Subrequests: « 10,000/request » on the paid plan; « waitUntil can extend execution for up to 30 seconds after the response is sent » | https://developers.cloudflare.com/workers/platform/limits/ | 2026-12-21 | yes (2026-12-21) |
| « wrangler secret put creates a new version of the Worker and deploys it immediately. » | https://developers.cloudflare.com/workers/configuration/secrets/ | 2026-12-21 | yes (2026-12-21) |
| `secrets.required` makes a deploy fail when a named secret is missing; an optional secret is not added to it « just to generate its type »; with `secrets.required` set, optional secrets « are not loaded from local files » | https://developers.cloudflare.com/workers/configuration/secrets/ | 2026-12-21 | corrected (2026-12-21) |

## For the design — judgements, not page facts

*Left out of the public edition: private working material; what it settled is stated where it applies.*

## Not established

*Left out of the public edition: private working material; what it settled is stated where it applies.*
