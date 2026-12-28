// The site's own picture (design/decisions.md; src/site-picture.ts), what a link to its home shows: none
// yet, or one that WhatsApp takes. Another size, or 600 KB, and the build stops here.

import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanJpeg } from "../src/jpeg.ts";
import { SITE_PICTURE } from "../src/site-picture.ts";

test("the site's picture is a JPEG of 1200 × 630 under 600,000 bytes, with no tag block left in it", { skip: SITE_PICTURE.jpeg ? false : "there is none yet" }, () => {
  const bytes = Buffer.from(SITE_PICTURE.jpeg, "base64"), jpeg = cleanJpeg(bytes);
  assert.ok(jpeg.ok);
  assert.deepEqual([jpeg.width, jpeg.height, bytes.length < 600_000, jpeg.bytes.length], [1200, 630, true, bytes.length]);
});
