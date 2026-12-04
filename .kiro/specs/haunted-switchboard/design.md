# Design Document: The Haunted Switchboard

## Overview

One React page shows the shared board in the Kiro Crew sidebar. Crew provides
the verified human principal. The Gateway stores the board and runs the same
TypeScript domain rules on every change. The original board and its fictional
actors provide regression fixtures.

## Stack

| Part | Choice |
| --- | --- |
| UI | React and the Crew App SDK, with the existing React board as an ESM bundle |
| Build | Vite 8: `npm run build` = `tsc -b && vite build` |
| Tests | Vitest + jsdom + Testing Library: `npm test` = `vitest run` |
| Lint | oxlint (from the template): `npm run lint` |
| Shared board | Crew-authenticated app route and SQLite, with one transaction per write |

## Architecture

```text
Crew sidebar (src/crew.tsx) → board (src/App.tsx)
  → Crew app API (backend/routes.py), with the authenticated human principal
  → SQLite board (src/server/boardStore.ts) → domain commands and transitions
  → viewer-scoped snapshot and action feedback
```

- The domain has no React, no I/O and no `Date.now()`. Callers pass `now`.
- A command returns a transition outcome, the resulting state and a message.
  A rejected command leaves the state unchanged. Acceptance rechecks eligibility
  at the Gateway's current time.
- The write transaction loads the latest state and records the command ID so
  a retry cannot apply the same action twice.
- The UI hides or disables actions the domain would reject, but the domain
  still checks every action.

### Layout

```text
src/domain/types.ts         shared types (source of truth)
src/domain/skills.ts        SKILL_KEYS, normalizeSkillTag, toSkillKey
src/domain/availability.ts  15-minute window, isAvailable, minutesLeft
src/domain/selectors.ts     canViewRequest, viewRequest, isEligibleHelper, matchHelpers
src/domain/index.ts         one import point for the board's domain code
src/domain/transitions.ts   request lifecycle, member settings (D3), tasks and skills (D5)
src/domain/time.ts          instants <-> datetime-local wall time in the room's zone (D5)
src/data/fixture.ts         createDemoFixture(start)
src/crew.tsx                Crew page and shared-board refresh
backend/routes.py           Crew authentication and route registration
src/server/boardStore.ts    transactional shared state and viewer projection
```

## Data model

`src/domain/types.ts` is the source of truth. The demo store, the React UI and
the Gateway storage all use these types. Every room-scoped record has `roomId`.

| Type | Fields | Notes |
| --- | --- | --- |
| `Room` | `id`, `name`, `timeZone` | `timeZone` is IANA, for example `Asia/Kolkata`. The board shows and edits times in it. |
| `Person` | `id`, `displayName` | Not tied to a room. |
| `Member` | `roomId`, `personId`, `skills`, `availableUntil`, `focus` | One row per person per room. `availableUntil` is a timestamp or `null` (off). |
| `Task` | `id`, `roomId`, `title`, `ownerId`, `dueAt`, `status` | The owner is separate from any request author. `dueAt` is an instant. `status` is `open` or `done`, and requests never change it. |
| `HelpRequest` | `id`, `roomId`, `taskId`, `authorId`, `skill`, `ask`, `visibility`, `status`, `durationMinutes`, `createdAt`, `nextStep`, `resolvedAt` | `visibility` is `{ kind: 'room' }` or `{ kind: 'direct', recipientId }`. The next step lives here (D5), so it is only as visible as its request. |
| `Connection` | `id`, `roomId`, `requestId`, `helperId`, `status`, `invitedAt`, `respondedAt` | The invitation. Status `invited`, `accepted` (connected), `declined`, `canceled`, `stale` or `completed`. Only `invited` and `accepted` are active. |
| `SwitchboardData` | `rooms`, `people`, `members`, `tasks`, `requests`, `connections` | Everything the board reads. |
| `HelperMatch` | `personId`, `displayName`, `skill`, `availableUntil`, `minutesLeft`, `reason`, `reciprocal` | Matcher output. |

- `Timestamp` is epoch milliseconds (UTC). It maps to Postgres `timestamptz`.
- `SkillKey` is one of `SKILL_KEYS` in `src/domain/skills.ts`. Free text goes
  through `toSkillKey`, which trims, lowercases and hyphenates, then returns a
  key or `null`.
- Transitions return `TransitionResult`. Rejection codes are `not-found`,
  `forbidden`, `not-eligible`, `invalid-state` and `invalid-input`.

Constants: `AVAILABILITY_WINDOW_MS` = 15 min in `availability.ts`. `ASK_MAX` = 140
and `NEXT_STEP_MAX` = 280 in `transitions.ts`.

## Rules (D2 selectors)

```text
isAvailable(m, now)        = !m.focus && m.availableUntil !== null && m.availableUntil > now
canViewRequest(viewer, r)  = viewer has a Member row in r.roomId
                             && (r.visibility.kind === 'room'
                                 || viewer === r.authorId
                                 || viewer === r.visibility.recipientId)
isEligibleHelper(m, r, now) = m.roomId === r.roomId
                             && m.personId !== r.authorId
                             && isAvailable(m, now)
                             && some normalized tag of m === normalized r.skill
                             && canViewRequest(m.personId, r)
```

- `matchHelpers(data, { requestId, viewerId, now })` returns `[]` when the
  viewer cannot view the request.
- Each match has a reason, for example "Ravi has pitch-review and is available
  for 15 more min." A direct ask adds "is the named recipient".
- Order: later `availableUntil` first, then display name (ignoring case), then
  person ID. Input order never changes the result.
- `minutesLeft` rounds up, so 1 ms left reads "1 more min".
- Two-way hint: set when the candidate has an `open` ask in the same room that
  the requester can view and is eligible to help with at `now`. The earliest
  such ask wins. The hint never changes eligibility or order.

## Request state machine

```mermaid
stateDiagram-v2
  [*] --> open: a room member creates it (the author)
  open --> pending: author invites a matched helper
  pending --> connected: invited helper accepts and still qualifies
  pending --> open: helper declines
  pending --> open: author cancels the invitation
  pending --> open: accept finds the helper no longer eligible (stale)
  connected --> open: author or connected helper cancels
  open --> resolved: author resolves with a next step
  connected --> resolved: author resolves (connection completed)
  open --> withdrawn: author withdraws
  pending --> withdrawn: author withdraws (invitation canceled)
  connected --> withdrawn: author withdraws (connection canceled)
  resolved --> [*]
  withdrawn --> [*]
```

## Transitions (D3)

All live in `src/domain/transitions.ts`. Each takes `(data, input)`, where
`input` holds `actorId` and `now`, plus `newId` when it creates a record.

| Function | Actor | Needs | Effect |
| --- | --- | --- | --- |
| `createRequest` | room member (author) | known skill, ask 1-140 after trim, recipient in the room | request `open` |
| `sendInvitation` | author | request `open`, no active connection, helper in `matchHelpers` | connection `invited`, request `pending` |
| `acceptInvitation` | invited helper | connection `invited`, request `pending` | still eligible: `accepted`, request `connected`. Not eligible: `stale`, request `open`, outcome `invitation-closed` with a reason |
| `declineInvitation` | invited helper | connection `invited` | `declined`, request `open` |
| `cancelConnection` | author, or the connected helper once accepted | connection `invited` or `accepted` | `canceled`, request `open` |
| `resolveRequest` | author | request `open` or `connected`, next step 1-280 after trim | request `resolved` with `nextStep` and `resolvedAt`, accepted connection `completed`, task unchanged |
| `withdrawRequest` | author | request `open`, `pending` or `connected` | request `withdrawn`, active connection `canceled` |
| `setAvailability` | the member | on or off | on: window ends at `now + 15 min`, Focus off. Off: `null` |
| `setFocus` | the member | on or off | on: Focus on, window cleared. Off: Focus off |
| `createTask` | room member | title 1-80 after trim, due instant later than `now` | new task, owner = actor, `open` |
| `updateTask` | task owner | valid title, due instant or state | task fields patched |
| `setSkills` | the member | every tag parses to a skill key | skills saved in `SKILL_KEYS` order |

`createRequest` also needs `durationMinutes` (5, 10, 15 or 30) and an `open` task.
`visibleNextSteps(data, viewerId, taskId)` lists next steps from resolved
requests the viewer can view, newest first.

Each returns `{ outcome, data, message }`. `applied` means the action happened.
`invitation-closed` means acceptance closed a stale invitation instead.
`rejected` adds a `code` and returns the same `data` object, unchanged.

## Original demo fixture

- `createDemoFixture(start)` builds the base fixture from one start time.
  `createDemoBoard(start)` adds Meera's open `pitch-review` ask (the ghost)
  through `createRequest`. Tests pass it a fixed clock and simulate member
  changes with `src/data/DemoBoard.test-support.tsx`.
- The ghost card shows `Request: <status>` and `Connection: <status> (<helper>)`.
  A CSS cable lights while the connection is `accepted`. The resolved next step
  shows on the original task card.

## Fixture

| Member | Skill tags | Available | Focus |
| --- | --- | --- | --- |
| Meera | `api-debugging` | yes, until start + 15 min | no |
| Ravi | `pitch-review` | yes, until start + 15 min | no |
| Tara (third reviewer) | `pitch-review` | no | yes |

- Task: "Client demo deck", owner Meera, `dueAt = start + 90 min`.
- No requests or connections at start.
- IDs: room `room-demo`, task `task-client-demo-deck`, people `person-meera`,
  `person-ravi` and `person-tara`.
- Expected: for Meera's `pitch-review` request with `room` visibility,
  `matchHelpers` returns only Ravi. Available to Help shows Meera
  (`api-debugging`) and Ravi (`pitch-review`), not Tara.

## Shared Crew board

- Each Gateway has one board in the app data directory. SQLite stores a board
  snapshot and the outcome of each member's submitted command ID.
- A verified Crew human joins on first use. The API supplies the actor ID and
  checks the current board transactionally for each write.
- The viewer receives the room's tasks and members, plus the asks and
  connections visible to that viewer. A direct next step follows its ask's
  audience.
- Active clients read the board every four seconds and when their window
  regains focus. The Gateway clock decides invitation eligibility.

## Error handling

- Text input is trimmed before checks.
- The domain returns an error code. The UI shows a short message and keeps
  the state.

## Testing strategy

- D1: smoke test of the board shell in `src/App.test.tsx`.
- D2: `src/domain/matcher.test.ts` covers the Ravi fixture, exact tags, expiry
  at the boundary, Focus, cross-room exclusion, direct visibility, stable ties
  and the hidden-ask hint.
- Domain writes (D3): one unit test per status change, plus every rejection.
- Fixture: a contract test for Requirement 8.
- UI: component tests for the actor switch and the full walkthrough
  (Meera asks, invites Ravi, Ravi accepts, Meera resolves, the next step shows
  on the task).
- Gate for every part: `npm test` and `npm run build` pass.

## Decisions

1. Task owner and request author are separate fields. Any member of the room
   may ask for a hand on a room task (D3 enforces membership). This replaces
   the D1 rule that only the task owner may ask.
2. Availability and Focus exclude each other: turning one on turns the other off.
3. An invitation goes stale when acceptance finds the helper no longer
   eligible. There is no separate timer. (Changed in D3: was "15 minutes after
   it was sent".)
4. A decline reopens the request, like a canceled or stale invitation.
5. Resolve works from `open` or `connected`, not `pending`. Withdraw works from
   `open`, `pending` or `connected`. Both close the active connection.
   (Changed in D3: resolve needed `connected`.)
6. The task shows the latest next step.
7. Tara is the fictional name of the third reviewer.
8. A window that ends exactly at `now` is over.
9. A person outside the room sees no request, even when named as its recipient.
10. The two-way hint is a label only. It never decides who may help.
11. The author or the connected helper may cancel a connection. An invited
    helper declines instead of canceling.
12. A rejected transition returns the same data object, so nothing changes.
13. D5 moved the next step from the task to the request. A task can show
    several results, one per resolved request, each only to its viewers.
14. The board's time zone is the room's `timeZone`. The demo room uses
    `Asia/Kolkata`. Due times are stored as instants.
15. A new task needs a due time later than now. An edit may set any valid time.
16. "Time needed" is shown on the ask but does not change matching.
