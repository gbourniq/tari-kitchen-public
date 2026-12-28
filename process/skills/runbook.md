---
name: runbook
description: "Write the steps a person does by hand, then walk them through: the runbook-writer drafts procedures/NN-slug.md, the verifier checks each step against the official docs, then one step at a time, an agent running every command"
argument-hint: "<the job, e.g. the API key, the address> — or walk <NN> to follow a written one"
---
*As of release 7.* You are the **orchestrator** running runbook-writer → verifier → dissent, then the walk-through. The job: $ARGUMENTS

Agents never create an account, register a domain, buy or pay: those are `You:` steps. Every command and check is an `Agent:` step. `walk <NN>` on a procedure already verified goes straight to the second half.

**Writing it**
1. **Pre-flight.** The design file and plan line that call for the job (none: propose `/design` first); the `research/` files on the vendor (a missing fact: the researcher first); the next free `NN`, allocated by you.
2. **Runbook-writer** with the job, the target file, `procedures/README.md`, the design and research files, and the parallel-work footer of `process/roles.md`.
3. **Verifier**, lens official docs: each step's action and expected result against the page as read, quoted raw; a renamed menu, a step the page does not show or a price not in `research/` is `corrected` or `unsupported`. The writer applies the log.
4. **Dissent**, lens: can a person follow it on a phone without asking? The writer applies what you accept.
5. **After.** A `TODO.md` row for the owner to run it; a decision needed first goes to `DECISIONS.md` with a recommendation; checks green; commit.

**Walking through it**, when the owner says go
- **One step at a time**, its title and `Do:` as written; never the next before the current one is done.
- An `Agent:` step you run yourself, one command per call, and show the result against « You should see ». A command that would drop, reset or remove the cook's data waits for an export proven by a restore and the owner's approval. A live deploy waits for the owner's yes.
- A `You:` step you wait for.
- **A secret's value is never shown or repeated, and never written into the repository.** The person saves it in a secrets file outside the repository. If it is pasted in chat instead, store it there from a private temporary file without echoing it, or ask the person to. The next step reads it into the platform's store and checks it by name only.
- **What went differently** is corrected in the procedure the same session, with the date. After one full run it leaves `draft`, and the `TODO.md` row closes.

Sub-agents do not commit; you do, last and alone, explicit paths.

Hand back, short: the procedure's path, its minutes, the number of steps of each kind, the steps that cost money with their source, the verifier's counts; after a walk, what was corrected; then, numbered, only what the owner must decide before running it.
