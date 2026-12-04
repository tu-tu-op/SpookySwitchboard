---
inclusion: always
---

# Session protocol

Each session is cut off at 30 minutes. Note the start time first.
Start verification at minute 20. Stop work by minute 25.

## 1. Start (minutes 0-3)

1. Read `HANDOFF.md`: status, last results and the first resume action.
2. Read `.kiro/specs/haunted-switchboard/tasks.md` and find the current task.
   Read only the requirements and design sections that task links.
3. Check the targeted Git diff for the files you will touch:
   `git status --short`, then `git diff -- <paths>`.
   Preserve user changes. Never discard or overwrite them.

## 2. Checkpoint

- Before editing: update `HANDOFF.md` with the part, `IN PROGRESS`, the
  current task and the next action.
- After each useful milestone (dependencies installed, a test passes, a task
  is done): update `HANDOFF.md` with what is done and the next action.

## 3. Work (until minute 20)

- One spec task at a time. Make the smallest change that meets it.
- Write or update tests with the change.
- Tick a task in `tasks.md` only when its checks pass.

## 4. Verify (start at minute 20)

- Run `npm test`, then `npm run build`.
- Record each exact command and its result: pass or fail, test counts and the
  first error line.

## 5. Stop (by minute 25)

- Update `HANDOFF.md` with: status (`PASS`, `IN PROGRESS` or `BLOCKED`), the
  exact results, the files changed, and one first resume action.
- If a test is unfinished, record its current state and the first resume action.
- Mark a part `PASS` only when its gate passes. If a command fails, record the
  failing command and its first error line, then stop.

## Secrets

- Never put secrets (API keys, tokens, passwords, Supabase service role keys)
  in agent memory, `HANDOFF.md`, specs, steering, commits or logs.
- Local keys live only in `.env.local`, which `.gitignore` excludes via `*.local`.
