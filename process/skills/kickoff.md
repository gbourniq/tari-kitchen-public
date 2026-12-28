---
name: kickoff
description: "Take over the orchestrator role in a fresh session: orient from HANDOVER.md and the live state of the repository, propose the next one or two items, wait for go-ahead"
argument-hint: "[optional: what this session should focus on]"
disable-model-invocation: true
---
*As of release 7.* You are taking over the **orchestrator** role. `process/roles.md` holds its loop: open it when you are about to dispatch, review or promote. `process/contract.md` applies without exception.

Focus for this session: $ARGUMENTS

1. **Orient.** Read `HANDOVER.md`, then branch, last commits and dirty files, then `PLAN.md` (« This month » and « This week »), `DECISIONS.md`, the owner items of `TODO.md` and the carry-over of the newest `worklog/` entry. On a fresh copy these do not exist yet: create them from the descriptions in `process/contract.md`, and start from `design/README.md` and `app/README.md`. If the owner says « resume », `HANDOVER.md` alone is enough.
2. **Open content documents only in the task that needs them**, never at kickoff.
3. **Commits you did not make in the last minutes, or dirty files you did not touch**: say so and work defensively.
4. **Propose** the top one or two items with the reason and whether they are ready. A line that waits on the owner alone is named as the blocker, never proposed.
5. **End with**, in ten lines at most: the one thing that matters, three next actions with the role for each, what to drop or park; then two numbered lists, « waiting on the owner » and « decisions for the owner » (an empty one says « none »). Ask which to start, and wait.

**At the end of the session**, when something landed: a worklog line, `HANDOVER.md` rewritten as the last edit, checks, then commit with explicit paths, last and alone, and push.
