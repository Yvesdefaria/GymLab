Objective: Add durable repeatable achievement claims for selected consistency cycles while keeping the local-first design portable to a future backend.
Branch: `feat/logros-repetibles` | Delivery: `ask-on-risk` | Runner: `npm test`, `npm run build`, Python Playwright e2e

## Specs

### S1 — Repeatable consistency achievements

The user asked for achievements “que los logros se pudieran conseguir mas de una vez”, “para que el usuario se motive a ser constante” and to “enfocarlo a logros dificiles/constancia”.

Scope: selected existing consistency achievements may produce more than one durable claim by cycle/run. Existing unique achievements keep their current criteria. No escalating prestige levels.

Acceptance: a new eligible cycle can produce a new claim for the same achievement; the same cycle cannot produce a duplicate.

Checks: pure domain tests for thresholds, cycle keys, run blocks, and idempotency.

### S2 — Future-backend portability

The user requires that “lo que hagamos ahora debe funcionar para cuando tengamos backend, asi sera mas sencillo migrar cuando toque”.

Scope: keep the domain contract independent of Dexie/React, use a deterministic natural claim key, and put persistence behind a repository interface. Do not implement backend, authentication, remote sync, or server validation in this feature.

Acceptance: the claim contract can be persisted by the local adapter now and mapped to a future owner-scoped server uniqueness constraint later. Do not describe `SYNC_TABLES` as implementing remote sync.

Checks: domain imports remain pure; local repository enforces duplicate prevention by natural key.

### S3 — Focused subtasks

The user asked to “dividelo en subtareas para asi tener un mejor foco en lo que hay que hacer”.

Scope: implement task-by-task in the order below with code, tests, and docs for each behavior together.

Acceptance: each task has stable ID, linked spec, route/status, verification, and commit evidence in this document.

Checks: update this logbook after each task; do not mark a task complete without observed checks.

### S4 — Unreachable achievements excluded

The user requested “para el caso de logros inalcanzables de momento dejalos fuera y despues vemos que hacemos con ello”.

Scope: do not make achievements without a current completion signal repeatable. `guias-completas` remains unchanged and out of this feature. Do not add new unlock sources.

Acceptance: no new behavior depends on unavailable completion signals.

Checks: tests cover the in-scope pilot only; verify no catalog IDs or unrelated criteria were changed.

### S5 — Reviewed design before implementation

The user requested “revisa este plan en busqueda de fallos o mejoras antes de implementarlo” and then “haz los cambios necesarias para hacer el spec y empezar a implementar”.

Scope: this spec incorporates the plan review. Implementation remains gated on the user's approval of the written design.

Acceptance: user approves this spec before the implementation plan and any source-code change.

Checks: builder-check complete; review findings resolved or explicitly listed for the user.

## Tasks

| ID | Spec | Task | Route | Status | Commit |
|---|---|---|---|---|---|
| T0 | S1–S5 | Approve reviewed design; write implementation plan after approval. | inline | builder-check passed; pending user approval | — |
| T1 | S1–S2 | Define pure claim contract, repeat policies, deterministic period/run keys, and current-cycle progress; add domain tests. | inline | not started | — |
| T2 | S2 | Add typed Dexie claim table and repository interface/adapter with atomic `claimIfAbsent`; add repository tests. Risk: item 1 (new persisted claim records). | inline | not started | — |
| T3 | S1–S4 | Add idempotent legacy bootstrap, preserving unlocked achievements, existing counts, variants, and activation boundary. Risk: item 1 (persisted-state migration). | inline | not started | — |
| T4 | S2–S4 | Integrate backup replace/merge and factory reset semantics for claims; cover legacy backups. Risk: item 1 (restore/reset changes stored records). | inline | not started | — |
| T5 | S1–S4 | Connect provider/evaluation to claim insertion; keep prior claims durable and celebrate only newly inserted claims. | inline | not started | — |
| T6 | S1 | Show cycle progress and repeat interval in achievement detail/gallery; preserve current medal and accessibility behavior; update es/en. | inline | not started | — |
| T7 | S1–S5 | Add focused end-to-end coverage; run complete suite/build and required review/verification. | inline | not started | — |

## Log

### L1 — Original request

“como has podido observar , me gustaria que los logros se pudieran conseguir mas de una vez, para que el usuario se motive a ser constante, actualmente se puede pero los criterios son mas bien aplicables una vez , por lo que me gustaria enfocarlo a logros dificiles/constancia , propon y vemos como abordarlo”

### L2 — Backend portability and scope

“ok, pero ten en cuenta que lo que hagamos ahora debe funcionar para cuando tengamos backend, asi sera mas sencillo migrar cuando toque, me gustan las propuesta que me has dado, dividelo en subtareas para asi tener un mejor foco en lo que hay que hacer, para el caso de logros inalcanzables de momento dejalos fuera y despues vemos que hacemos con ello”

### L3 — Plan review

“revisa este plan en busqueda de fallos o mejoras antes de implementarlo”

### L4 — Specification and implementation request

“haz los cambios necesarias para hacer el spec y empezar a implementar”

### L5 — Planning evidence

The current `SYNC_TABLES` installs local `uid`/`updatedAt` hooks only; it is not a remote sync implementation. Current achievement counters are stored in meta, and backup import has replace/merge semantics that must explicitly account for the new claims table.

### L6 — Design review calls

- The first repeatable pilot covers weekly volume, daily steps, monthly steps, four-week workout consistency, and seven consecutive meal-logging days.
- `entreno-5-dias` is not made repeatable because its current criterion rewards five consecutive workout days. `racha-4` is deferred from repeat behavior because its threshold depends on the current active plan, not a historical per-week plan target.
- `guias-completas` remains unchanged and out of scope because no completion signal exists.
- Claims are durable once awarded; source-data edits/deletes do not revoke claims. Factory reset clears claims; replace-import replaces them.
- Existing installations start repeatable cycles at the next full eligible cycle; pre-activation periods do not award repeat claims.
- These are design defaults pending user approval; no product code has been changed.

### L7 — Builder check

A fresh read-only builder-check reviewed the complete spec and found no unanswered questions that would materially change the implementation plan. The reviewer did not inspect source feasibility; the parent spot-checked the cited domain, persistence, backup, and sync-hook contracts against the repository. Spec remains pending user approval; no source code has been changed.
