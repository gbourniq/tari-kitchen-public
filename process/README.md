# process/ — how agents build and maintain this project

*The rules, the roles and the ready-made agent and skill definitions. As of release 7.*

| Here | What it is | Read it |
|---|---|---|
| [contract.md](contract.md) | the working rules: trust, the capture → check → promote → retire loop, proof, the live site, data, secrets, privacy, git, hand-back | first, before changing anything |
| [roles.md](roles.md) | the roster, the orchestrator's loop, parallel work, independent review, merging readings, which model for what | before dispatching an agent |
| [lessons.md](lessons.md) | what went wrong and what closed it, from reviews and test runs | before building or reviewing something similar |
| [testing.md](testing.md) | the test layers, what each proves and cannot | before writing or trusting a test |
| [agents/](agents/) | [architect](agents/architect.md) · [developer](agents/developer.md) · [researcher](agents/researcher.md) · [verifier](agents/verifier.md) · [dissent](agents/dissent.md) · [tester](agents/tester.md) · [planner](agents/planner.md) · [runbook-writer](agents/runbook-writer.md) | each is one role's specification |
| [skills/](skills/) | [kickoff](skills/kickoff.md) · [design](skills/design.md) · [runbook](skills/runbook.md) · [plan](skills/plan.md) · [corrections](skills/corrections.md) · [idea](skills/idea.md) · [intake](skills/intake.md) | each is one procedure the main session runs |

## How the parts fit

```mermaid
flowchart LR
  O[Owner] --> S[Main session: orchestrator]
  S --> A[architect] --> D[design/]
  S --> Dev[developer] --> App[app/]
  S --> R[researcher] --> N[staging/]
  N --> V[verifier and dissent] --> S
  D --> Dev
  App --> G[gate, test copy, tester] --> S
  S -->|owner's yes| L[live site]
```

Roles write only in their own folder. Nobody reviews their own work. The orchestrator decides, promotes and commits.

## Using them with Claude Code

Copy from the repository root:

- `process/agents/<name>.md` to `.claude/agents/<name>.md`;
- `process/skills/<name>.md` to `.claude/skills/<name>/SKILL.md`.

Paths inside the definitions are from the repository root. Then create the working files the method uses, which are not part of this copy: `staging/`, `worklog/`, `HANDOVER.md`, `PLAN.md`, `TODO.md`, `DECISIONS.md` ([contract.md](contract.md) §2).

The commands that run the code are in [`app/README.md`](../app/README.md); the steps a person does by hand are in [`procedures/`](../procedures/README.md).
