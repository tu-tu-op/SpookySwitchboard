# Requirements Document

## Introduction

The Haunted Switchboard is one board where a team sees upcoming tasks, asks
for a quick hand on a task, and finds who can help right now. It is installed
as a Kiro Crew app. One shared board belongs to each Gateway.

The D1–D7 sections record the behavior built and tested before the Crew
cutover. The fictional data is a regression fixture. The current shared board
derives identities from Crew and keeps its state on the Gateway.

### Crew release acceptance

1. The app opens from Crew's sidebar after a clean local install and enable.
2. Each admitted human opens the board under their verified Crew identity.
3. Gateway writes use the current stored state and enforce the task owner's,
   request author's and invited helper's permissions.
4. A direct ask, its connection, and its next step reach only its author and
   recipient. A third member can see the shared task separately.
5. The board refreshes across active Crew sessions. Saved work survives reload.

## Glossary

| Term | Meaning |
| --- | --- |
| Room | A team space. One board per room. |
| Member | A person in a room, with skill tags, a 15-minute availability option and a Focus option. |
| Available | Availability is on, its 15-minute window has not ended, and Focus is off. |
| Task | Upcoming work with a title, an owner and a due time. |
| Request | A task-linked ask for help with one skill, a short ask and a visibility. |
| Visibility | `room` (every room member sees it) or `direct` (only the requester and one named recipient see it). |
| Requester | The request's author. Stored separately from the task owner. |
| Invitation | A requester's offer to one helper to take one request. Stored as a `Connection`. |
| Room-external person | Someone with no membership in the request's room. |
| Eligible helper | A member who may receive an invitation for a request (Requirement 5.1). |
| Next step | The nonempty text a requester writes when resolving a request. |
| Actor | The member the demo is currently acting as. |

## Requirements

### Requirement 1: One board

**User Story:** As a member, I want one board with three columns, so that I
see work, asks and helpers in one place.

#### Acceptance Criteria

1. THE board SHALL show three columns in this order: Upcoming tasks, Needs a Hand, Available to Help.
2. THE Upcoming tasks column SHALL list the room's tasks by due time, soonest first, with the owner and the time left (for example "due in 90 min").
3. THE Needs a Hand column SHALL list the open, pending and connected requests that the actor can see.
4. THE Available to Help column SHALL list available members with their skill tags.
5. WHILE a member is in Focus, THE Available to Help column SHALL NOT list that member.

### Requirement 2: Skills, availability and Focus

**User Story:** As a member, I want to show my skills and when I can help, so
that people ask me only when it suits me.

#### Acceptance Criteria

1. THE system SHALL store a set of canonical skill keys per member, in lowercase kebab-case (for example `pitch-review`).
2. WHEN a member turns availability on, THE system SHALL mark the member available until 15 minutes later.
3. WHILE a member's window ends at or before now, THE system SHALL treat the member as not available.
4. WHEN a member turns availability off, THE system SHALL treat the member as not available at once.
5. WHEN a member turns Focus on, THE system SHALL turn that member's availability off.
6. WHEN a member turns availability on, THE system SHALL turn that member's Focus off.

### Requirement 3: Task-linked help requests

**User Story:** As a member, I want to ask for a hand on a task, so that the
right person can help fast.

#### Acceptance Criteria

1. WHEN the actor creates a request, THE system SHALL require a linked task, one skill key, a short ask of 1 to 140 characters after trimming, and a visibility.
2. THE system SHALL store the request's author separately from the linked task's owner.
3. WHERE visibility is `direct`, THE system SHALL require a recipient who is a room member other than the requester.
4. WHEN a valid request is created, THE system SHALL set its status to `open`.
5. IF any field is missing or invalid, THEN THE system SHALL reject the request and leave the board unchanged.
6. WHERE visibility is `direct`, THE system SHALL show the request only to the requester and the named recipient.
7. IF the viewer is a room-external person, THEN THE system SHALL hide the request, whatever its visibility.

### Requirement 4: Request status

**User Story:** As a member, I want each request to have one clear status, so
that I know what happens next.

#### Acceptance Criteria

1. THE system SHALL give each request exactly one status: `open`, `pending`, `connected`, `resolved` or `withdrawn`.
2. THE system SHALL allow only these status changes:

   | From | Event | To |
   | --- | --- | --- |
   | open | requester sends an invitation | pending |
   | pending | invited helper accepts and still qualifies | connected |
   | pending | invited helper declines | open |
   | pending | requester cancels the invitation | open |
   | pending | acceptance finds the helper no longer eligible | open |
   | connected | requester or connected helper cancels | open |
   | open, connected | requester resolves with a next step | resolved |
   | open, pending, connected | requester withdraws | withdrawn |

3. IF an action does not match a row in the table above, THEN THE system SHALL reject it and leave the board unchanged.
4. THE system SHALL treat `resolved` and `withdrawn` as final.
5. WHEN a request is withdrawn or resolved, THE system SHALL close its active connection in the same change.

### Requirement 5: Invitations

**User Story:** As a requester, I want to invite one eligible helper, so that
help is direct and nobody is spammed.

#### Acceptance Criteria

1. THE system SHALL treat a member as an eligible helper for a request only when all of these hold: the membership is in the request's room; the member is not the requester; the member has the exact normalized skill key; the member is not in Focus and their window ends after now; and the member can see the request (for `direct` visibility, the member is the recipient).
2. WHEN the requester sends an invitation to an eligible helper on an open request, THE system SHALL create a pending invitation and set the request to `pending`.
3. IF the actor is not the requester, or the helper is not eligible, or the request is not `open`, THEN THE system SHALL reject the invitation.
4. THE system SHALL allow at most one pending invitation per request.
5. WHEN the invited helper accepts and still qualifies under 5.1 at that moment, THE system SHALL mark the invitation accepted and set the request to `connected`.
6. WHEN the invited helper declines, THE system SHALL mark the invitation declined and set the request to `open`.
7. WHEN the requester cancels a pending invitation, THE system SHALL mark it canceled and set the request to `open`.
8. IF the invited helper no longer qualifies under 5.1 when accepting, THEN THE system SHALL mark the invitation stale, set the request to `open`, and return a reason the UI can show.
9. IF anyone other than the invited helper accepts or declines, THEN THE system SHALL reject the action.
10. IF a canceled, stale or answered invitation is accepted or declined, THEN THE system SHALL reject the action.
11. WHEN the requester or the connected helper cancels an accepted connection, THE system SHALL mark it canceled and set the request to `open`.

### Requirement 6: Resolve with a next step

**User Story:** As a requester, I want to close a request with a next step, so
that the task shows what to do now.

#### Acceptance Criteria

1. WHEN the requester resolves an open or connected request with a next step of 1 to 280 characters after trimming, THE system SHALL set the request to `resolved` and store the trimmed next step on the request.
2. WHEN a request is resolved, THE system SHALL show its next step on the linked task in Upcoming tasks, only to people who can view the request.
3. IF the next step is empty or only spaces, THEN THE system SHALL reject the resolve and leave the board unchanged.
4. IF the actor is not the requester, THEN THE system SHALL reject the resolve.
5. WHEN a request is resolved or withdrawn, THE system SHALL leave the task unchanged.

### Requirement 7: Public demo (historical)

**User Story:** As a visitor, I want to try the board safely, so that I can
see the whole flow without an account.

#### Acceptance Criteria

1. THE demo SHALL run only on fictional local data in the browser, with no network calls and no sign-in.
2. THE demo SHALL say on screen that it is a demo with fictional data.
3. THE demo SHALL show a labeled actor switch ("Acting as") that lists the fixture members.
4. WHEN the actor changes, THE demo SHALL show the board from that member's view and run every action as that member.
5. THE demo SHALL apply the same rules as live rooms (Requirements 2 to 6).
6. WHEN the visitor chooses Reset, THE demo SHALL restore the fixture.
7. THE demo SHALL save its state in versioned localStorage and restore it after a reload.
8. IF storage is unavailable or a save fails, THEN THE demo SHALL keep its state in the tab and show that status.
9. THE demo SHALL show the request and connection states as text, light a cable when a connection is accepted, and show the next step on the original task.

### Requirement 8: Demo fixture

**User Story:** As a developer, I want one fixed demo story, so that tests and
the demo show the same thing.

#### Acceptance Criteria

1. THE fixture SHALL contain these fictional members:

   | Member | Skill tags | Available | Focus |
   | --- | --- | --- | --- |
   | Meera | `api-debugging` | yes | no |
   | Ravi | `pitch-review` | yes | no |
   | Tara (third reviewer) | `pitch-review` | no | yes |

2. THE fixture SHALL contain the task "Client demo deck", owned by Meera, due 90 minutes after the demo starts.
3. THE base fixture SHALL start with no requests and no connections. THE browser demo SHALL start from it plus Meera's open `pitch-review` ask on "Client demo deck" (the ghost), timed from the moment of load or reset.
4. WHEN Meera asks for `pitch-review` on "Client demo deck" with `room` visibility, THE eligible helpers SHALL be exactly Ravi.
5. THE Available to Help column SHALL list Meera with `api-debugging` and Ravi with `pitch-review`, and SHALL NOT list Tara.

### Requirement 9: Live Crew board

**User Story:** As a team, I want a private live room, so that real work stays
with real members.

#### Acceptance Criteria

1. The board SHALL derive the acting person from Crew's verified human principal.
2. The Gateway SHALL store the board in the app's SQLite database.
3. THE system SHALL let only authenticated Crew members read or write the board and enforce the audience on every ask.
4. THE system SHALL check every write on the Gateway against Requirements 2 to 6.
5. The Gateway SHALL apply each command ID at most once per member.

### Requirement 10: Project checks

**User Story:** As a developer, I want repeatable checks, so that every
session ends with a clear pass or fail.

#### Acceptance Criteria

1. `npm test` SHALL run the Vitest suite once and exit.
2. `npm run build` SHALL type-check with `tsc -b` and then build with Vite.
3. THE repo SHALL include `package-lock.json`.

### Requirement 11: Helper matching

**User Story:** As a requester, I want a short, explained list of who can help
now, so that I can pick a helper fast.

#### Acceptance Criteria

1. THE matcher SHALL take `now` as an input and SHALL NOT read the clock itself.
2. THE matcher SHALL return only eligible helpers (Requirement 5.1), each with a readable reason.
3. THE matcher SHALL match skills by exact canonical key after normalizing case, spaces and underscores, with no prefix or fuzzy match.
4. THE matcher SHALL order helpers by most time left, then display name ignoring case, then person ID, whatever the input order.
5. IF the viewer cannot view the request, THEN THE matcher SHALL return no helpers.
6. WHERE a candidate has an open ask in the same room that the requester can view and is eligible to help with, THE matcher SHALL add a two-way label.
7. THE two-way label SHALL NOT change eligibility or order, and an ask hidden from the requester SHALL NOT create one.

### Requirement 12: Transition module

**User Story:** As a UI developer, I want one pure module for every lifecycle
change, so that the UI never reimplements the rules.

#### Acceptance Criteria

1. EACH transition SHALL take the actor ID and `now`, plus an ID generator when it creates a record, and SHALL NOT read the clock or make IDs itself.
2. EACH transition SHALL return the next data and a readable message.
3. IF the actor is not allowed or the state does not allow the action, THEN THE transition SHALL return the same data object unchanged with a rejection code.
4. WHEN an acceptance or resolution is retried after the request finished, THE system SHALL reject it without reopening the request or adding active records.

### Requirement 13: Own tasks and blockers

**User Story:** As a demo visitor, I want to add my own task and blocker, so
that I can try the flow without the prewritten story.

#### Acceptance Criteria

1. WHEN the actor adds a task, THE system SHALL require a title of 1 to 80 characters after trimming and a due time later than now, and SHALL make the actor its owner with state `open`.
2. THE system SHALL store due times as instants and SHALL show and edit them in the room's time zone.
3. IF anyone other than the owner edits a task's title, due time or open/done state, THEN THE system SHALL reject it and leave the board unchanged.
4. WHEN the actor posts a blocker, THE system SHALL require an open task, a skill, a short ask, a time needed of 5, 10, 15 or 30 minutes, and a room or named-member audience.
5. THE system SHALL let each member edit the skills they offer, offer 15 minutes of availability, and turn Focus on or off.
6. WHILE time passes, THE board SHALL drop helpers whose window has ended from discovery without a click.
7. IF no one matches an open ask, THEN THE board SHALL keep the ask visible and say that nobody can help right now.
8. WHERE a candidate's own open ask is one the requester can help with (11.6), THE board SHALL show "Can help each other".
9. THE system SHALL show a request's next step on its task only to people who can view that request.
