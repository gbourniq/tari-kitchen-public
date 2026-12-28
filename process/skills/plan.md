---
name: plan
description: "What should I work on right now; `tidy` = finish the in-flight work before something new; or `debrief <text>` after something happened: the planner re-cuts PLAN.md and answers in ten lines"
argument-hint: "[tidy · debrief <text>] — or blank"
---
*As of release 7.* Dispatch the **planner** with: $ARGUMENTS

**Blank**: the planner reads `PLAN.md`, the newest worklog carry-over, `DECISIONS.md` and `TODO.md`, re-cuts the plan (lines, closed items out of « This week ») and answers in ten lines at most.

**`debrief <text>`**: the planner saves the text word for word to `staging/YYYY-MM-DD-debrief-<slug>.md`, updates priorities it changes, and answers: what to do differently, what to drop.

**`tidy`**: your own act, no planner. Go through every « This week » line until none is left that should not be:
1. **Done** (struck through, or the files show it): close it, naming the commit or file.
2. **Overdue or stale**: read what it points at. Finished: close. Wanted and small enough: do it now. Wanted later: park it with a reason, or move it to `TODO.md`. Not wanted: close as dropped, with why.
3. **Really in flight**: finish it if a session can; else say in one line where it stands.
4. **Needs the owner**: ask once, numbered, one line each, with a recommendation. Never a question an agent can settle.

End with the list as it now stands (« clean », or each line left and why), checks, commit.

The planner does not commit; you do, explicit paths. Relay its ten lines word for word.
