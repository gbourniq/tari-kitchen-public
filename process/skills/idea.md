---
name: idea
description: "Run the idea loop on something just said: capture it word for word, assess it in five lines, send the checkable parts to a researcher, queue it for the owner's decision"
argument-hint: "<the idea>"
---
*As of release 7.* You are the **orchestrator** running the idea loop. The idea, word for word: $ARGUMENTS

1. **Capture**: `staging/YYYY-MM-DD-idea-<slug>.md`: the words as given, then five lines: impact · cost · what already exists (search before assuming) · what it would produce · the smallest version that runs.
2. **Check**: a `researcher` on every checkable claim. What the sources cannot support is listed for the owner to confirm.
3. **Route**: if it becomes material, dispatch the owning role; if it is a task, give it to the `planner` as a proposal; if it is for later, a `TODO.md` row that says who raised it, the owner or an agent.
4. **Decide**: one `DECISIONS.md` row when only the owner can say keep, change or drop.
5. Commit, push, hand back in the shape of `process/contract.md`, saying plainly what waits on the owner.
