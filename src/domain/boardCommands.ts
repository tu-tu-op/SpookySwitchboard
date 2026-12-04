import { canViewRequest } from './selectors.ts'
import {
  acceptInvitation,
  cancelConnection,
  createRequest,
  createTask,
  declineInvitation,
  resolveRequest,
  sendInvitation,
  setAvailability,
  setFocus,
  setSkills,
  updateTask,
  withdrawRequest,
  type IdGenerator,
  type TransitionResult,
} from './transitions.ts'
import type { PersonId, RoomId, SwitchboardData, TaskStatus, Timestamp } from './types.ts'

export type BoardCommand =
  | { type: 'add-task'; title: string; dueAt: number }
  | { type: 'edit-task'; taskId: string; title: string; dueAt: number; status: TaskStatus }
  | { type: 'post-ask'; taskId: string; skill: string; ask: string; durationMinutes: number; recipientId: string | null }
  | { type: 'invite'; requestId: string; helperId: string }
  | { type: 'accept' | 'decline' | 'cancel'; connectionId: string }
  | { type: 'record'; requestId: string; nextStep: string }
  | { type: 'withdraw'; requestId: string }
  | { type: 'skills'; skills: readonly string[] }
  | { type: 'availability' | 'focus'; on: boolean }

export type BoardFeedback = Pick<TransitionResult, 'outcome' | 'message'>

export interface BoardView {
  actorId: PersonId
  roomId: RoomId
  revision: number
  data: SwitchboardData
}

export interface BoardResponse {
  view: BoardView
  feedback?: BoardFeedback
}

/** Validate JSON before passing it to the domain transitions. Identity never comes from JSON. */
export function isBoardCommand(input: unknown): input is BoardCommand {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return false
  const command = input as Record<string, unknown>
  const text = (key: string) => typeof command[key] === 'string'
  switch (command.type) {
    case 'add-task':
      return text('title') && validDate(command.dueAt)
    case 'edit-task':
      return text('taskId') && text('title') && validDate(command.dueAt) &&
        (command.status === 'open' || command.status === 'done')
    case 'post-ask':
      return text('taskId') && text('skill') && text('ask') &&
        typeof command.durationMinutes === 'number' && (command.recipientId === null || text('recipientId'))
    case 'invite':
      return text('requestId') && text('helperId')
    case 'accept':
    case 'decline':
    case 'cancel':
      return text('connectionId')
    case 'record':
      return text('requestId') && text('nextStep')
    case 'withdraw':
      return text('requestId')
    case 'skills':
      return Array.isArray(command.skills) && command.skills.every((skill) => typeof skill === 'string')
    case 'availability':
    case 'focus':
      return typeof command.on === 'boolean'
    default:
      return false
  }
}

function validDate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(new Date(value).getTime())
}

export function applyBoardCommand(
  data: SwitchboardData,
  actorId: PersonId,
  roomId: RoomId,
  now: Timestamp,
  newId: IdGenerator,
  command: BoardCommand,
): TransitionResult {
  const actor = { actorId, now }
  switch (command.type) {
    case 'add-task':
      return createTask(data, { ...actor, roomId, newId, title: command.title, dueAt: command.dueAt })
    case 'edit-task':
      return updateTask(data, {
        ...actor,
        taskId: command.taskId,
        title: command.title,
        dueAt: command.dueAt,
        status: command.status,
      })
    case 'post-ask':
      return createRequest(data, {
        ...actor,
        newId,
        taskId: command.taskId,
        skill: command.skill,
        ask: command.ask,
        durationMinutes: command.durationMinutes,
        visibility: command.recipientId === null
          ? { kind: 'room' }
          : { kind: 'direct', recipientId: command.recipientId },
      })
    case 'invite':
      return sendInvitation(data, { ...actor, newId, requestId: command.requestId, helperId: command.helperId })
    case 'accept':
      return acceptInvitation(data, { ...actor, connectionId: command.connectionId })
    case 'decline':
      return declineInvitation(data, { ...actor, connectionId: command.connectionId })
    case 'cancel':
      return cancelConnection(data, { ...actor, connectionId: command.connectionId })
    case 'record':
      return resolveRequest(data, { ...actor, requestId: command.requestId, nextStep: command.nextStep })
    case 'withdraw':
      return withdrawRequest(data, { ...actor, requestId: command.requestId })
    case 'skills':
      return setSkills(data, { ...actor, roomId, skills: command.skills })
    case 'availability':
      return setAvailability(data, { ...actor, roomId, on: command.on })
    case 'focus':
      return setFocus(data, { ...actor, roomId, on: command.on })
  }
}

/** Filter private asks and their complete connection history before sending data to a member. */
export function boardForMember(data: SwitchboardData, actorId: PersonId, roomId: RoomId): SwitchboardData {
  const members = data.members.filter((member) => member.roomId === roomId)
  if (!members.some((member) => member.personId === actorId)) {
    return { rooms: [], people: [], members: [], tasks: [], requests: [], connections: [] }
  }
  const memberIds = new Set(members.map((member) => member.personId))
  const requests = data.requests.filter((request) =>
    request.roomId === roomId && canViewRequest(data, actorId, request),
  )
  const requestIds = new Set(requests.map((request) => request.id))
  return {
    rooms: data.rooms.filter((room) => room.id === roomId),
    people: data.people.filter((person) => memberIds.has(person.id)),
    members,
    tasks: data.tasks.filter((task) => task.roomId === roomId),
    requests,
    connections: data.connections.filter((connection) => requestIds.has(connection.requestId)),
  }
}
