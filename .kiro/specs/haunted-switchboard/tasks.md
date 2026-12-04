# Implementation Plan

The Crew cutover supersedes the old static submission and the proposed
Supabase hosting path for this version. The D1–D7 entries preserve the
development history. The Crew release is tracked in `HANDOFF.md`.

- [x] 1. D1: project setup and checks
  - React + TypeScript + Vite from the official `react-ts` template
  - Vitest + jsdom + Testing Library; `npm test` runs once
  - Board shell smoke test in `src/App.test.tsx`
  - This spec and `.kiro/steering/session-protocol.md`
  - _Requirements: 1.1, 7.2, 10.1, 10.2, 10.3_

- [x] 2. D2: domain model and helper matcher (read-only)
  - [x] 2.1 Shared types in `src/domain/types.ts`: room IDs on room-scoped records, task owner separate from request author, direct recipient, due and availability timestamps
  - [x] 2.2 Canonical skill keys and normalization in `src/domain/skills.ts`
  - [x] 2.3 15-minute window, `isAvailable` and `minutesLeft` in `src/domain/availability.ts`
  - [x] 2.4 `canViewRequest` and `viewRequest` in `src/domain/selectors.ts`
  - [x] 2.5 `matchHelpers` with reasons, stable order and the optional two-way label
  - [x] 2.6 `createDemoFixture(start)` in `src/data/fixture.ts`
  - [x] 2.7 Tests in `src/domain/matcher.test.ts`: Ravi fixture, exact tags, expiry at the boundary, Focus, cross-room exclusion, direct visibility, stable ties, hidden ask gives no two-way label
  - _Requirements: 2.1, 2.3, 3.2, 3.6, 3.7, 5.1, 8.1-8.4, 11.1-11.7_

- [x] 3. D3: request lifecycle transitions in `src/domain/transitions.ts`
  - [x] 3.1 `setAvailability` and `setFocus`
  - [x] 3.2 `createRequest` with input checks
  - [x] 3.3 `sendInvitation` (matcher-checked, one active invitation), `acceptInvitation` (eligibility recheck), `declineInvitation` and `cancelConnection`
  - [x] 3.4 `resolveRequest` (open or connected, trimmed next step on the task) and `withdrawRequest`, each closing the active connection
  - [x] 3.5 Tests in `src/domain/transitions.test.ts`: happy path, second invitation, wrong actor, Focus change between invite and accept, decline and retry, cancel, whitespace next step, requester-only closure, late retry
  - _Requirements: 2.2-2.6, 3.1, 3.3-3.5, 4.1-4.5, 5.2-5.11, 6.1-6.5, 12.1-12.4_

- [x] 4. D4: Meera-Ravi flow on the main screen
  - [x] 4.1 `createDemoBoard(start)`: fixture plus Meera's open ask (the ghost), timed from load or reset
  - [x] 4.2 Versioned localStorage in `src/state/demoStorage.ts`, in-tab fallback with a status line, Reset demo
  - [x] 4.3 Labeled "Demo role" picker and three panels: Upcoming tasks, Needs a Hand, Available to Help
  - [x] 4.4 Controls: invite Ravi, accept, decline, record the next step; text states; CSS cable lit on acceptance; next step on the task
  - [x] 4.5 Walkthrough test in `src/DemoFlow.test.tsx`: flow, reload, reset and replay, decline, no storage
  - [x] 4.6 Browser gate: Meera invites, Ravi accepts, Meera records "Open with the customer quote", refresh keeps it, Reset and replay
  - _Requirements: 1.1-1.5, 7.1-7.9, 8.3, 8.5_

- [x] 5. D5: own tasks and blockers
  - [x] 5.1 Model: `Task.status`, `Room.timeZone`, request `durationMinutes`; next step moved onto the request (demo save v2)
  - [x] 5.2 Owner-only `createTask` and `updateTask`, `setSkills`, `visibleNextSteps`, `src/domain/time.ts`
  - [x] 5.3 Screen: add and edit task, post blocker (skill, ask, time needed, audience), my skills, 15-minute offer, Focus, clock tick, empty states, "Can help each other"
  - [x] 5.4 Tests: `src/domain/tasks.test.ts` and `src/OwnTask.test.tsx`
  - [x] 5.5 Gate: `npm test`, `npm run build`, and a browser run of the D5 flow
  - _Requirements: 6.1-6.5, 11.6, 13.1-13.9_

- [x] 6. D6: haunted visual pass
  - [x] 6.1 Dark violet and brass theme, ghost outline on open, pending label, cable light, next-step reveal
  - [x] 6.2 Phone width with Upcoming first, keyboard focus, reduced motion
  - _Requirements: 1.1-1.5, 7.9_

- [x] 7. D7: verified static submission (local build; not deployed or submitted)
  - [x] 7.1 README with setup, test and build commands, demo behavior and the judge path
  - [x] 7.2 Scoped Kiro hook `.kiro/hooks/test-on-save.json` (PostFileSave on `src/**/*.ts(x)`, runs `npm test`)
  - [x] 7.3 Fixed loopback preview address in `vite.config.ts`
  - [x] 7.4 `SUBMISSION.md`: release checklist, Devpost fields, Kiro write-up, demo script
  - [x] 7.5 Gate: `npm test`, `npm run build`, `git diff --check`, and a first-visitor run on the Vite preview server (`npm run preview` itself not run from the agent shell)
  - _Requirements: 7.1-7.9, 10.1-10.3_

- [x] 8. Crew cutover
  - [x] 8.1 Installable dashboard module and shared SQLite state
  - [x] 8.2 Crew-scoped identity, checked writes and viewer-specific request data
  - [x] 8.3 Windows installation, reload, private invite and concurrent acceptance checks
  - _Requirements: 9.1-9.5_
