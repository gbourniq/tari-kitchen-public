---
name: corrections
description: "Apply the owner's pasted marks on what they read: save the batch word for word, split it by kind, apply it by lane, one commit for the batch"
argument-hint: "<the marks: document or page, and what is wrong or what to say instead>"
---
*As of release 7.* You are the **orchestrator** running the corrections loop. The batch, word for word: $ARGUMENTS

The owner's words are never sharpened, quantified or paraphrased. Wording the owner supplies wins over style rules. A corrected fact replaces the old text; the old stays in git, and a record row it contradicts is marked *superseded*, never deleted.

1. **Save first**: `staging/YYYY-MM-DD-corrections-<n>.md`, the batch uncorrected and dated; never retired. A mark that cannot be placed becomes one numbered question at the end; apply the rest.
2. **Split**, one line per mark: target (file and line or heading) and kind: **fact** · **wording** · **length or tone** · **drop** · **read, fine** · **answer** to a question a document held.
3. **Facts and answers go to the record first**, as the owner's word; then the documents that restate them change.
4. **Apply by lane**: one agent per lane per batch, never one per mark, on disjoint files, with the marks and the note's path. An approved document gets before → after proposals, applied only where the owner said « apply ». Each hands back at most ten lines: mark → change → file. You write no product content.
5. **Check and commit**: checks green, one commit for the batch, push.
6. **Close**: one worklog line; `HANDOVER.md` only if what waits on the owner changed. Hand back at most 15 lines: mark → change → file, then numbered questions for the marks not applied.

No research and no new material unless a mark asks for it. A batch of twenty marks is one round of at most five agents.
