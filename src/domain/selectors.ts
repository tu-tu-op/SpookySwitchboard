import { isAvailable, minutesLeft, type AvailableMember } from './availability.ts'
import { normalizeSkillTag, type SkillKey } from './skills.ts'
import type {
  HelpRequest,
  HelperMatch,
  Member,
  PersonId,
  ReciprocalHint,
  RequestId,
  RoomId,
  SwitchboardData,
  TaskId,
  Timestamp,
} from './types.ts'

export function findMember(
  data: SwitchboardData,
  roomId: RoomId,
  personId: PersonId,
): Member | undefined {
  return data.members.find(
    (member) => member.roomId === roomId && member.personId === personId,
  )
}

export function displayNameOf(data: SwitchboardData, personId: PersonId): string {
  return data.people.find((person) => person.id === personId)?.displayName ?? personId
}

/**
 * Only members of the request's room may view it. A room ask is open to every
 * member. A direct ask is open to its author and its named recipient only.
 */
export function canViewRequest(
  data: SwitchboardData,
  viewerId: PersonId,
  request: HelpRequest,
): boolean {
  if (findMember(data, request.roomId, viewerId) === undefined) return false
  if (request.visibility.kind === 'room') return true
  return viewerId === request.authorId || viewerId === request.visibility.recipientId
}

/** The request if the viewer may see it, otherwise null. */
export function viewRequest(
  data: SwitchboardData,
  viewerId: PersonId,
  requestId: RequestId,
): HelpRequest | null {
  const request = data.requests.find((candidate) => candidate.id === requestId)
  if (request === undefined) return null
  return canViewRequest(data, viewerId, request) ? request : null
}

/** Exact match after normalizing both tags. No prefix or fuzzy match. */
export function hasSkill(member: Member, skill: string): boolean {
  const wanted = normalizeSkillTag(skill)
  return member.skills.some((tag) => normalizeSkillTag(tag) === wanted)
}

/**
 * One-way eligibility: same room, not the author, available at now, the exact
 * skill, and able to view the request (so a direct ask allows only its named
 * recipient). Reciprocity never enters this check.
 */
export function isEligibleHelper(
  data: SwitchboardData,
  request: HelpRequest,
  member: Member,
  now: Timestamp,
): member is AvailableMember {
  return (
    member.roomId === request.roomId &&
    member.personId !== request.authorId &&
    isAvailable(member, now) &&
    hasSkill(member, request.skill) &&
    canViewRequest(data, member.personId, request)
  )
}

export interface MatchQuery {
  requestId: RequestId
  /** Who is looking. A request hidden from them gives no matches. */
  viewerId: PersonId
  now: Timestamp
}

/**
 * Eligible helpers for a request, each with a readable reason.
 * Order: most time left first, then display name, then person ID.
 */
export function matchHelpers(data: SwitchboardData, query: MatchQuery): HelperMatch[] {
  const request = viewRequest(data, query.viewerId, query.requestId)
  if (request === null) return []

  return data.members
    .filter((member): member is AvailableMember =>
      isEligibleHelper(data, request, member, query.now),
    )
    .map((member) => toHelperMatch(data, request, member, query.now))
    .sort(compareMatches)
}

function toHelperMatch(
  data: SwitchboardData,
  request: HelpRequest,
  member: AvailableMember,
  now: Timestamp,
): HelperMatch {
  const name = displayNameOf(data, member.personId)
  const left = minutesLeft(member, now)
  const who =
    request.visibility.kind === 'direct'
      ? `${name} is the named recipient, has`
      : `${name} has`

  return {
    personId: member.personId,
    displayName: name,
    skill: request.skill,
    availableUntil: member.availableUntil,
    minutesLeft: left,
    reason: `${who} ${request.skill} and is available for ${left} more min.`,
    reciprocal: findReciprocal(data, request, member, now),
  }
}

/**
 * Optional two-way hint: the candidate has an open ask in the same room that
 * the requester can view and is eligible to help with at now.
 */
function findReciprocal(
  data: SwitchboardData,
  request: HelpRequest,
  candidate: Member,
  now: Timestamp,
): ReciprocalHint | null {
  const requester = findMember(data, request.roomId, request.authorId)
  if (requester === undefined) return null

  const theirAsk = data.requests
    .filter(
      (other) =>
        other.id !== request.id &&
        other.roomId === request.roomId &&
        other.authorId === candidate.personId &&
        other.status === 'open' &&
        canViewRequest(data, requester.personId, other) &&
        isEligibleHelper(data, other, requester, now),
    )
    .sort((a, b) => a.createdAt - b.createdAt || compareText(a.id, b.id))
    .at(0)
  if (theirAsk === undefined) return null

  const candidateName = displayNameOf(data, candidate.personId)
  const requesterName = displayNameOf(data, requester.personId)
  return {
    requestId: theirAsk.id,
    skill: theirAsk.skill,
    label: `Two-way: ${candidateName} also needs ${theirAsk.skill}, which ${requesterName} can help with.`,
  }
}

export interface VisibleNextStep {
  requestId: RequestId
  skill: SkillKey
  nextStep: string
  resolvedAt: Timestamp
}

/**
 * Next steps shown on a task: one per resolved request the viewer may view,
 * newest first. A direct ask's next step stays with its author and recipient.
 */
export function visibleNextSteps(
  data: SwitchboardData,
  viewerId: PersonId,
  taskId: TaskId,
): VisibleNextStep[] {
  return data.requests
    .flatMap((request) =>
      request.taskId === taskId &&
      request.status === 'resolved' &&
      request.nextStep !== null &&
      canViewRequest(data, viewerId, request)
        ? [
            {
              requestId: request.id,
              skill: request.skill,
              nextStep: request.nextStep,
              resolvedAt: request.resolvedAt ?? request.createdAt,
            },
          ]
        : [],
    )
    .sort((a, b) => b.resolvedAt - a.resolvedAt || compareText(a.requestId, b.requestId))
}

function compareMatches(a: HelperMatch, b: HelperMatch): number {
  return (
    b.availableUntil - a.availableUntil ||
    compareText(a.displayName.toLowerCase(), b.displayName.toLowerCase()) ||
    compareText(a.personId, b.personId)
  )
}

function compareText(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}
