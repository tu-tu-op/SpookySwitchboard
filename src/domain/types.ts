import type { SkillKey } from './skills.ts'

// Shared between the Crew board and Gateway storage. Every room-scoped record
// carries its roomId.

/** Milliseconds since the Unix epoch (UTC). */
export type Timestamp = number

export type RoomId = string
export type PersonId = string
export type TaskId = string
export type RequestId = string
export type ConnectionId = string

export interface Room {
  id: RoomId
  name: string
  /** IANA time zone the board shows and edits times in, e.g. 'Asia/Kolkata'. */
  timeZone: string
}

/** A person, independent of any room. */
export interface Person {
  id: PersonId
  displayName: string
}

/** A person's membership in one room, with their help settings there. */
export interface Member {
  roomId: RoomId
  personId: PersonId
  skills: readonly SkillKey[]
  /** Available only while availableUntil > now. Null means availability is off. */
  availableUntil: Timestamp | null
  focus: boolean
}

export const TASK_STATUSES = ['open', 'done'] as const

export type TaskStatus = (typeof TASK_STATUSES)[number]

export interface Task {
  id: TaskId
  roomId: RoomId
  title: string
  /** Who owns the task. Only the owner edits it. Not necessarily who asks for help. */
  ownerId: PersonId
  /** An instant. The board shows it in the room's time zone. */
  dueAt: Timestamp
  /** Open or done. Requests never change it. */
  status: TaskStatus
}

export type RequestVisibility =
  | { kind: 'room' }
  | { kind: 'direct'; recipientId: PersonId }

export const REQUEST_STATUSES = [
  'open',
  'pending',
  'connected',
  'resolved',
  'withdrawn',
] as const

export type RequestStatus = (typeof REQUEST_STATUSES)[number]

export interface HelpRequest {
  id: RequestId
  roomId: RoomId
  taskId: TaskId
  /** Who asked. Kept separate from the task owner. */
  authorId: PersonId
  skill: SkillKey
  ask: string
  visibility: RequestVisibility
  status: RequestStatus
  /** Rough minutes of help wanted: one of HELP_DURATIONS. */
  durationMinutes: number
  createdAt: Timestamp
  /** Set on resolve. Shown on the task only to people who can view this request. */
  nextStep: string | null
  resolvedAt: Timestamp | null
}

export const CONNECTION_STATUSES = [
  'invited',
  'accepted',
  'declined',
  'canceled',
  'stale',
  'completed',
] as const

export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number]

/**
 * An invitation from a request's author to one helper. `invited` and
 * `accepted` (connected) are active. `completed` closes an accepted
 * connection when its request resolves.
 */
export interface Connection {
  id: ConnectionId
  roomId: RoomId
  requestId: RequestId
  helperId: PersonId
  status: ConnectionStatus
  invitedAt: Timestamp
  respondedAt: Timestamp | null
}

/** The board data model, projected for each viewer by the Gateway. */
export interface SwitchboardData {
  rooms: readonly Room[]
  people: readonly Person[]
  members: readonly Member[]
  tasks: readonly Task[]
  requests: readonly HelpRequest[]
  connections: readonly Connection[]
}

/** Optional two-way hint on a match. Never affects eligibility or order. */
export interface ReciprocalHint {
  requestId: RequestId
  skill: SkillKey
  label: string
}

export interface HelperMatch {
  personId: PersonId
  displayName: string
  skill: SkillKey
  availableUntil: Timestamp
  minutesLeft: number
  /** Readable sentence explaining why this person matches. */
  reason: string
  reciprocal: ReciprocalHint | null
}
