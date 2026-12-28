# research/ — the outside facts the design rests on

*What Anthropic, Cloudflare, Apple and Telegram allow, cost and do: one topic a file, every fact from its official page
with the day it was read.*

| File | What it holds |
|---|---|
| [cloudflare-workers-runtime.md](cloudflare-workers-runtime.md) | Workers: limits, `waitUntil`, Durable Objects, cron, domains, versions, rollback, secrets |
| [cloudflare-d1-and-r2.md](cloudflare-d1-and-r2.md) | the database and the bucket: limits, Time Travel, export, jurisdiction, prices |
| [claude-api-for-her-chat.md](claude-api-for-her-chat.md) | the Claude API: models, prices, images, tools, streaming, caching, limits, errors, what is kept |
| [claude-opus-5-6-for-her-chat.md](claude-opus-5-6-for-her-chat.md) | the model in use, and what in `app/src` rests on each fact |
| [telegram-bot-api.md](telegram-bot-api.md) | a bot that sends the owner his alerts |
| [ios-home-screen-and-input.md](ios-home-screen-and-input.md) | an iPhone: Home Screen web apps, dictation, photos, sharing |
| [view-transitions.md](view-transitions.md) | a photo that opens into the next page |

**The rule of the folder.** One claim a row, with the official address, the day it was read, and « yes » or « corrected »
from a second agent who opened the page again. A blog or a forum is a lead, never a source. A fact older than 90 days is
read again before a decision rests on it. What no official page settles is « not established », and the design does not
depend on it until a real device has shown it. Prices are the pages' own on the day read: check them before you use them.
