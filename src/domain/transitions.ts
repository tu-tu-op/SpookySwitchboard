import { AVAILABILITY_WINDOW_MS, isAvailable, MINUTE_MS } from './availability.ts'
import {
  canViewRequest,
  displayNameOf,
  findMember,
  hasSkill,
  isEligibleHelper,
  matchHelpers,
} from './selectors.ts'
import { SKILL_KEYS, toSkillKey } from './skills.ts'
import {
  TASK_STATUSES,
  type Connection,
  type ConnectionId,
  type ConnectionStatus,
  type HelpRequest,
  type Member,
  type PersonId,
  type RequestId,
  type RequestStatus,
  type RequestVisibility,
  type RoomId,
  type SwitchboardData,
  type Task,
  type TaskId,
  type TaskStatus,
  type Timestamp,
} from './types.ts'

// Pure state transitions for the request lifecycle. Each one takes the current
// data, the actor, `now` and (when it creates a record) an ID generator, and
// returns the next data. Nothing here reads a clock or makes IDs by itself.

export const ASK_MAX = 140
export const NEXT_STEP_MAX = 280
export const TITLE_MAX = 80
/** Minutes of help a request may ask for. */
export const HELP_DURATIONS: readonly number[] = [5, 10, 15, 30]

export type RejectionCode =
  | 'not-found'
  | 'forbidden'
  | 'not-eligible'
  | 'invalid-state'
  | 'invalid-input'

/** Always store `data` as the next state and show `message`. */
export type TransitionResult =
  | { outcome: 'applied'; data: SwitchboardData; message: string }
  /** Acceptance found the helper no longer eligible: invitation stale, request open. */
  | { outcome: 'invitation-closed'; data: SwitchboardData; message: string }
  /** Nothing changed: `data` is the same object that was passed in. */
  | { outcome: 'rejected'; code: RejectionCode; data: SwitchboardData; message: string }

export type IdGenerator = () => string

export interface ActorInput {
  actorId: PersonId
  now: Timestamp
}

export interface CreateRequestInput extends ActorInput {
  newId: IdGenerator
  taskId: TaskId
  /** Free text. It must parse to a canonical skill key. */
  skill: string
  ask: string
  visibility: RequestVisibility
  durationMinutes: number
}

export interface SendInvitationInput extends ActorInput {
  newId: IdGenerator
  requestId: RequestId
  helperId: PersonId
}

export interface ConnectionInput extends ActorInput {
  connectionId: ConnectionId
}

export interface RequestInput extends ActorInput {
  requestId: RequestId
}

export interface ResolveInput extends RequestInput {
  nextStep: string
}

export interface MemberSettingInput extends ActorInput {
  roomId: RoomId
  on: boolean
}

const ACTIVE_REQUEST_STATUSES: readonly RequestStatus[] = ['open', 'pending', 'connected']

const CLOSED_MESSAGE: Record<ConnectionStatus, string> = {
  invited: 'This request is no longer waiting for this invitation.',
  accepted: 'This invitation was already accepted.',
  declined: 'This invitation was already declined.',
  canceled: 'This invitation was canceled.',
  stale: 'This invitation closed because the helper could no longer help.',
  completed: 'This request is already resolved.',
}

export function isActiveConnection(connection: Connection): boolean {
  return connection.status === 'invited' || connection.status === 'accepted'
}

export function activeConnectionOf(
  data: SwitchboardData,
  requestId: RequestId,
): Connection | undefined {
  return data.connections.find(
    (connection) => connection.requestId === requestId && isActiveConnection(connection),
  )
}

// ---------------------------------------------------------------- requests

/** Any member of the task's room may ask. The author is stored apart from the task owner. */
export function createRequest(
  data: SwitchboardData,
  input: CreateRequestInput,
): TransitionResult {
  const task = data.tasks.find((candidate) => candidate.id === input.taskId)
  if (task === undefined) return reject(data, 'not-found', 'That task no longer exists.')
  if (findMember(data, task.roomId, input.actorId) === undefined) {
    return reject(data, 'forbidden', 'Only members of this room can ask for a hand.')
  }
  if (task.status === 'done') {
    return reject(data, 'invalid-state', 'This task is done, so it takes no new asks.')
  }

  const skill = toSkillKey(input.skill)
  if (skill === null) {
    return reject(data, 'invalid-input', `"${input.skill.trim()}" is not a known skill.`)
  }
  const ask = input.ask.trim()
  if (ask.length === 0 || ask.length > ASK_MAX) {
    return reject(data, 'invalid-input', `Write a short ask of 1 to ${ASK_MAX} characters.`)
  }
  if (!HELP_DURATIONS.includes(input.durationMinutes)) {
    return reject(data, 'invalid-input', 'Pick how long you need: 5, 10, 15 or 30 min.')
  }
  if (input.visibility.kind === 'direct') {
    const { recipientId } = input.visibility
    if (recipientId === input.actorId || findMember(data, task.roomId, recipientId) === undefined) {
      return reject(data, 'invalid-input', 'Pick a recipient from this room other than yourself.')
    }
  }

  const id = input.newId()
  if (data.requests.some((request) => request.id === id)) {
    return reject(data, 'invalid-input', `Request ID ${id} is already used.`)
  }

  const request: HelpRequest = {
    id,
    roomId: task.roomId,
    taskId: task.id,
    authorId: input.actorId,
    skill,
    ask,
    visibility: input.visibility,
    status: 'open',
    durationMinutes: input.durationMinutes,
    createdAt: input.now,
    nextStep: null,
    resolvedAt: null,
  }
  return applied(
    { ...data, requests: [...data.requests, request] },
    `Asked for ${skill} on ${task.title}.`,
  )
}

/** The requester withdraws an active request. Any active connection is canceled with it. */
export function withdrawRequest(data: SwitchboardData, input: RequestInput): TransitionResult {
  const request = findRequest(data, input.requestId)
  if (request === undefined) return reject(data, 'not-found', 'That request no longer exists.')
  if (input.actorId !== request.authorId) {
    return reject(
      data,
      'forbidden',
      `Only ${displayNameOf(data, request.authorId)} can withdraw this request.`,
    )
  }
  if (!ACTIVE_REQUEST_STATUSES.includes(request.status)) {
    return reject(data, 'invalid-state', `This request is already ${request.status}.`)
  }

  const next = closeActiveConnection(
    setRequestStatus(data, request.id, 'withdrawn'),
    request.id,
    'canceled',
  )
  return applied(next, 'Request withdrawn.')
}

/**
 * The requester resolves an open or connected request with a trimmed,
 * nonempty next step. An accepted connection completes in the same change.
 * The next step is stored on the request, so only people who can view the
 * request see it on its task. The task itself does not change.
 */
export function resolveRequest(data: SwitchboardData, input: ResolveInput): TransitionResult {
  const request = findRequest(data, input.requestId)
  if (request === undefined) return reject(data, 'not-found', 'That request no longer exists.')
  if (input.actorId !== request.authorId) {
    return reject(
      data,
      'forbidden',
      `Only ${displayNameOf(data, request.authorId)} can resolve this request.`,
    )
  }
  if (request.status === 'pending') {
    return reject(data, 'invalid-state', 'Cancel the pending invitation before resolving.')
  }
  if (request.status !== 'open' && request.status !== 'connected') {
    return reject(data, 'invalid-state', `This request is already ${request.status}.`)
  }
  const nextStep = input.nextStep.trim()
  if (nextStep.length === 0 || nextStep.length > NEXT_STEP_MAX) {
    return reject(
      data,
      'invalid-input',
      `Write a next step of 1 to ${NEXT_STEP_MAX} characters.`,
    )
  }
  if (!data.tasks.some((task) => task.id === request.taskId)) {
    return reject(data, 'not-found', 'The linked task no longer exists.')
  }

  const resolved = closeActiveConnection(
    setRequestStatus(data, request.id, 'resolved'),
    request.id,
    'completed',
  )
  const next: SwitchboardData = {
    ...resolved,
    requests: resolved.requests.map((candidate) =>
      candidate.id === request.id
        ? { ...candidate, nextStep, resolvedAt: input.now }
        : candidate,
    ),
  }
  return applied(next, `Resolved. Next step: ${nextStep}`)
}

// ------------------------------------------------------------- invitations

/** The author invites a helper the matcher offers. One active invitation per request. */
export function sendInvitation(
  data: SwitchboardData,
  input: SendInvitationInput,
): TransitionResult {
  const request = findRequest(data, input.requestId)
  if (request === undefined) return reject(data, 'not-found', 'That request no longer exists.')
  if (input.actorId !== request.authorId) {
    return reject(
      data,
      'forbidden',
      `Only ${displayNameOf(data, request.authorId)} can invite a helper for this request.`,
    )
  }
  if (request.status !== 'open') {
    return reject(
      data,
      'invalid-state',
      request.status === 'pending'
        ? 'This request already has a pending invitation.'
        : `This request is ${request.status}, so it takes no invitations.`,
    )
  }
  if (activeConnectionOf(data, request.id) !== undefined) {
    return reject(data, 'invalid-state', 'This request already has an active invitation.')
  }

  const match = matchHelpers(data, {
    requestId: request.id,
    viewerId: input.actorId,
    now: input.now,
  }).find((candidate) => candidate.personId === input.helperId)
  if (match === undefined) {
    return reject(
      data,
      'not-eligible',
      `${displayNameOf(data, input.helperId)} cannot help with this request right now.`,
    )
  }

  const id = input.newId()
  if (data.connections.some((connection) => connection.id === id)) {
    return reject(data, 'invalid-input', `Connection ID ${id} is already used.`)
  }

  const connection: Connection = {
    id,
    roomId: request.roomId,
    requestId: request.id,
    helperId: input.helperId,
    status: 'invited',
    invitedAt: input.now,
    respondedAt: null,
  }
  const next = setRequestStatus(
    { ...data, connections: [...data.connections, connection] },
    request.id,
    'pending',
  )
  return applied(next, `Invited ${match.displayName} to help with ${request.skill}.`)
}

/**
 * Only the invited helper may accept. Room membership, skill, Focus and the
 * availability window are checked again at `now`. If the helper no longer
 * qualifies, the invitation goes stale and the request opens again.
 */
export function acceptInvitation(
  data: SwitchboardData,
  input: ConnectionInput,
): TransitionResult {
  const check = answerable(data, input)
  if (!check.ok) return check.rejection
  const { connection, request } = check
  const helperName = displayNameOf(data, connection.helperId)

  const member = findMember(data, request.roomId, connection.helperId)
  if (member === undefined || !isEligibleHelper(data, request, member, input.now)) {
    const next = setRequestStatus(
      updateConnection(data, connection.id, { status: 'stale' }),
      request.id,
      'open',
    )
    const why = ineligibleReason(data, request, member, helperName, input.now)
    return {
      outcome: 'invitation-closed',
      data: next,
      message: `${why} The invitation closed and the request is open again.`,
    }
  }

  const next = setRequestStatus(
    updateConnection(data, connection.id, { status: 'accepted', respondedAt: input.now }),
    request.id,
    'connected',
  )
  const authorName = displayNameOf(data, request.authorId)
  return applied(next, `${helperName} accepted. ${authorName} and ${helperName} are connected.`)
}

/** Only the invited helper may decline. The request opens again. */
export function declineInvitation(
  data: SwitchboardData,
  input: ConnectionInput,
): TransitionResult {
  const check = answerable(data, input)
  if (!check.ok) return check.rejection
  const { connection, request } = check

  const next = setRequestStatus(
    updateConnection(data, connection.id, { status: 'declined', respondedAt: input.now }),
    request.id,
    'open',
  )
  return applied(
    next,
    `${displayNameOf(data, connection.helperId)} declined. The request is open again.`,
  )
}

/**
 * The requester may cancel a pending invitation. The requester or the
 * connected helper may cancel an accepted connection. The request opens again.
 */
export function cancelConnection(
  data: SwitchboardData,
  input: ConnectionInput,
): TransitionResult {
  const connection = findConnection(data, input.connectionId)
  if (connection === undefined) {
    return reject(data, 'not-found', 'That invitation no longer exists.')
  }
  const request = findRequest(data, connection.requestId)
  if (request === undefined) return reject(data, 'not-found', 'That request no longer exists.')

  const expectedStatus =
    connection.status === 'invited'
      ? 'pending'
      : connection.status === 'accepted'
        ? 'connected'
        : null
  if (expectedStatus === null || request.status !== expectedStatus) {
    return reject(data, 'invalid-state', CLOSED_MESSAGE[connection.status])
  }

  const authorName = displayNameOf(data, request.authorId)
  const helperName = displayNameOf(data, connection.helperId)
  const isRequester = input.actorId === request.authorId
  const isConnectedHelper =
    connection.status === 'accepted' && input.actorId === connection.helperId
  if (!isRequester && !isConnectedHelper) {
    return reject(
      data,
      'forbidden',
      connection.status === 'accepted'
        ? `Only ${authorName} or ${helperName} can cancel this connection.`
        : `Only ${authorName} can cancel this invitation. ${helperName} can decline it.`,
    )
  }

  const next = setRequestStatus(
    updateConnection(data, connection.id, { status: 'canceled' }),
    request.id,
    'open',
  )
  return applied(
    next,
    connection.status === 'accepted'
      ? 'Connection canceled. The request is open again.'
      : 'Invitation canceled. The request is open again.',
  )
}

// ---------------------------------------------------------- member settings

/** On opens a 15-minute window and turns Focus off. Off clears the window. */
export function setAvailability(
  data: SwitchboardData,
  input: MemberSettingInput,
): TransitionResult {
  const member = findMember(data, input.roomId, input.actorId)
  if (member === undefined) return reject(data, 'forbidden', 'You are not in this room.')

  const patch: Partial<Member> = input.on
    ? { availableUntil: input.now + AVAILABILITY_WINDOW_MS, focus: false }
    : { availableUntil: null }
  return applied(
    updateMember(data, member, patch),
    input.on
      ? `Available for the next ${AVAILABILITY_WINDOW_MS / MINUTE_MS} min.`
      : 'Availability off.',
  )
}

/** On turns Focus on and clears the availability window. */
export function setFocus(data: SwitchboardData, input: MemberSettingInput): TransitionResult {
  const member = findMember(data, input.roomId, input.actorId)
  if (member === undefined) return reject(data, 'forbidden', 'You are not in this room.')

  const patch: Partial<Member> = input.on
    ? { focus: true, availableUntil: null }
    : { focus: false }
  return applied(updateMember(data, member, patch), input.on ? 'Focus on.' : 'Focus off.')
}

// -------------------------------------------------------------------- tasks

export interface CreateTaskInput extends ActorInput {
  newId: IdGenerator
  roomId: RoomId
  title: string
  /** An instant. The UI converts the board's wall time first. */
  dueAt: Timestamp
}

export interface UpdateTaskInput extends ActorInput {
  taskId: TaskId
  title?: string
  dueAt?: Timestamp
  status?: TaskStatus
}

/** Any room member may add a task. The actor becomes its owner. */
export function createTask(data: SwitchboardData, input: CreateTaskInput): TransitionResult {
  if (findMember(data, input.roomId, input.actorId) === undefined) {
    return reject(data, 'forbidden', 'Only members of this room can add tasks.')
  }
  const title = input.title.trim()
  if (title.length === 0 || title.length > TITLE_MAX) {
    return reject(data, 'invalid-input', `Write a task title of 1 to ${TITLE_MAX} characters.`)
  }
  if (!Number.isFinite(input.dueAt)) {
    return reject(data, 'invalid-input', 'Pick a valid due time.')
  }
  if (input.dueAt <= input.now) {
    return reject(data, 'invalid-input', 'Pick a due time later than now.')
  }
  const id = input.newId()
  if (data.tasks.some((task) => task.id === id)) {
    return reject(data, 'invalid-input', `Task ID ${id} is already used.`)
  }

  const task: Task = {
    id,
    roomId: input.roomId,
    title,
    ownerId: input.actorId,
    dueAt: input.dueAt,
    status: 'open',
  }
  return applied({ ...data, tasks: [...data.tasks, task] }, `Added ${title}.`)
}

/** Only the task owner may change its title, due time or open/done state. */
export function updateTask(data: SwitchboardData, input: UpdateTaskInput): TransitionResult {
  const task = data.tasks.find((candidate) => candidate.id === input.taskId)
  if (task === undefined) return reject(data, 'not-found', 'That task no longer exists.')
  if (input.actorId !== task.ownerId) {
    return reject(
      data,
      'forbidden',
      `Only ${displayNameOf(data, task.ownerId)} can edit this task.`,
    )
  }

  const patch: Partial<Task> = {}
  if (input.title !== undefined) {
    const title = input.title.trim()
    if (title.length === 0 || title.length > TITLE_MAX) {
      return reject(data, 'invalid-input', `Write a task title of 1 to ${TITLE_MAX} characters.`)
    }
    patch.title = title
  }
  if (input.dueAt !== undefined) {
    if (!Number.isFinite(input.dueAt)) {
      return reject(data, 'invalid-input', 'Pick a valid due time.')
    }
    patch.dueAt = input.dueAt
  }
  if (input.status !== undefined) {
    if (!TASK_STATUSES.includes(input.status)) {
      return reject(data, 'invalid-input', 'Pick open or done.')
    }
    patch.status = input.status
  }

  const next: SwitchboardData = {
    ...data,
    tasks: data.tasks.map((candidate) =>
      candidate.id === task.id ? { ...candidate, ...patch } : candidate,
    ),
  }
  return applied(next, `Saved ${patch.title ?? task.title}.`)
}

// ------------------------------------------------------------ offered skills

export interface SetSkillsInput extends ActorInput {
  roomId: RoomId
  /** Free-text tags. Each must parse to a canonical skill key. */
  skills: readonly string[]
}

/** A member edits the skills they offer. Unknown tags are refused. */
export function setSkills(data: SwitchboardData, input: SetSkillsInput): TransitionResult {
  const member = findMember(data, input.roomId, input.actorId)
  if (member === undefined) return reject(data, 'forbidden', 'You are not in this room.')

  const keys = input.skills.map(toSkillKey)
  if (keys.some((key) => key === null)) {
    return reject(data, 'invalid-input', 'Pick skills from the list.')
  }
  const skills = SKILL_KEYS.filter((key) => keys.includes(key))
  return applied(
    updateMember(data, member, { skills }),
    skills.length === 0 ? 'You offer no skills now.' : `You offer ${skills.join(', ')}.`,
  )
}

// ------------------------------------------------------------------ helpers

type Answerable =
  | { ok: true; connection: Connection; request: HelpRequest }
  | { ok: false; rejection: TransitionResult }

/** Checks shared by accept and decline: it exists, it is the helper, it is pending. */
function answerable(data: SwitchboardData, input: ConnectionInput): Answerable {
  const connection = findConnection(data, input.connectionId)
  if (connection === undefined) {
    return { ok: false, rejection: reject(data, 'not-found', 'That invitation no longer exists.') }
  }
  if (input.actorId !== connection.helperId) {
    return {
      ok: false,
      rejection: reject(
        data,
        'forbidden',
        `Only ${displayNameOf(data, connection.helperId)} can answer this invitation.`,
      ),
    }
  }
  const request = findRequest(data, connection.requestId)
  if (connection.status !== 'invited' || request === undefined || request.status !== 'pending') {
    return {
      ok: false,
      rejection: reject(data, 'invalid-state', CLOSED_MESSAGE[connection.status]),
    }
  }
  return { ok: true, connection, request }
}

function ineligibleReason(
  data: SwitchboardData,
  request: HelpRequest,
  member: Member | undefined,
  name: string,
  now: Timestamp,
): string {
  if (member === undefined) return `${name} is no longer in this room.`
  if (!hasSkill(member, request.skill)) return `${name} no longer lists ${request.skill}.`
  if (member.focus) return `${name} is in Focus now.`
  if (!isAvailable(member, now)) return `${name} is no longer available.`
  if (!canViewRequest(data, member.personId, request)) {
    return `${name} can no longer see this request.`
  }
  return `${name} can no longer help with this request.`
}

function applied(data: SwitchboardData, message: string): TransitionResult {
  return { outcome: 'applied', data, message }
}

function reject(data: SwitchboardData, code: RejectionCode, message: string): TransitionResult {
  return { outcome: 'rejected', code, data, message }
}

function findRequest(data: SwitchboardData, requestId: RequestId): HelpRequest | undefined {
  return data.requests.find((request) => request.id === requestId)
}

function findConnection(
  data: SwitchboardData,
  connectionId: ConnectionId,
): Connection | undefined {
  return data.connections.find((connection) => connection.id === connectionId)
}

function setRequestStatus(
  data: SwitchboardData,
  requestId: RequestId,
  status: RequestStatus,
): SwitchboardData {
  return {
    ...data,
    requests: data.requests.map((request) =>
      request.id === requestId ? { ...request, status } : request,
    ),
  }
}

function updateConnection(
  data: SwitchboardData,
  connectionId: ConnectionId,
  patch: Partial<Connection>,
): SwitchboardData {
  return {
    ...data,
    connections: data.connections.map((connection) =>
      connection.id === connectionId ? { ...connection, ...patch } : connection,
    ),
  }
}

function closeActiveConnection(
  data: SwitchboardData,
  requestId: RequestId,
  status: 'canceled' | 'completed',
): SwitchboardData {
  return {
    ...data,
    connections: data.connections.map((connection) =>
      connection.requestId === requestId && isActiveConnection(connection)
        ? { ...connection, status }
        : connection,
    ),
  }
}

function updateMember(
  data: SwitchboardData,
  target: Member,
  patch: Partial<Member>,
): SwitchboardData {
  return {
    ...data,
    members: data.members.map((member) => (member === target ? { ...member, ...patch } : member)),
  }
}
