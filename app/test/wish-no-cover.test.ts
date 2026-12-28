// A wish about the look is still previewed once she has kept « aucune » photo at the top: the settings the claim hands
// to the runner are taken back by the preview as they are (src/wishes.ts, `settingsOf`). Everything here is made up.

import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import { newId } from "../src/ids";
import { keepLook } from "../src/look/kept";
import { checkLook, NO_COVER, ROW_BACK } from "../src/look/settings";
import { stubTelegram, unstubTelegram, withBot } from "./stub-telegram";
import { FAILED, addHisKey, claim, result, runner, seedWish } from "./wish-helpers";

afterEach(() => unstubTelegram());

const test = () => withBot({ TARI_ENV: "test" });

describe("the look kept with no photo at the top, or with the row back", () => {
  it.each([["aucune", NO_COVER], ["the row back", ROW_BACK]])("%s: the claim's settings are previewed", async (_as, asked) => {
    await addHisKey();
    const checked = checkLook({ cover: asked });
    const cover = "given" in checked ? checked.given.cover! : null;
    const look = newId();
    await env.DB.prepare("INSERT INTO look (id, cover_recipe_id, proposed_by) VALUES (?, ?, 'elle')").bind(look, cover).run();
    expect(await keepLook(env, look)).toBe("done");
    const wish = await seedWish();
    const work = await claim(test());
    expect(work!.look.cover).toBe(cover);
    const res = await runner("souhaits/apercu", test(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ variant: "essai", look: work!.look }) });
    expect(res.status).toBe(200);
    stubTelegram();
    expect((await result(wish, FAILED, test()))[0]).toBe(200); // ended: one wish is in flight at a time
  });
});
