import { describe, expect, it } from 'vitest'
import {
  createDemoFixture,
  DEMO_PEOPLE,
  DEMO_ROOM_ID,
  DEMO_TASK_ID,
} from '../data/fixture.ts'
import { isAvailable, MINUTE_MS } from './availability.ts'
import { matchHelpers, viewRequest } from './selectors.ts'
import { normalizeSkillTag, toSkillKey } from './skills.ts'
import type {
  HelpRequest,
  HelperMatch,
  Member,
  Person,
  SwitchboardData,
  Task,
} from './types.ts'

const START = Date.UTC(2026, 11, 4, 18, 0)
const WINDOW_END = START + 15 * MINUTE_MS
const OTHER_ROOM_ID = 'room-other'
const { meera, ravi, tara } = DEMO_PEOPLE
const KAI: Person = { id: 'person-kai', displayName: 'Kai' }
const OMAR: Person = { id: 'person-omar', displayName: 'Omar' }

function deckAsk(overrides: Partial<HelpRequest> = {}): HelpRequest {
  return {
    id: 'req-deck',
    roomId: DEMO_ROOM_ID,
    taskId: DEMO_TASK_ID,
    authorId: meera,
    skill: 'pitch-review',
    ask: 'Can someone check my pitch flow?',
    visibility: { kind: 'room' },
    status: 'open',
    durationMinutes: 15,
    createdAt: START,
    nextStep: null,
    resolvedAt: null,
    ...overrides,
  }
}

function member(personId: string, patch: Partial<Member> = {}): Member {
  return {
    roomId: DEMO_ROOM_ID,
    personId,
    skills: ['pitch-review'],
    availableUntil: WINDOW_END,
    focus: false,
    ...patch,
  }
}

interface Extra {
  people?: Person[]
  members?: Member[]
  tasks?: Task[]
  requests?: HelpRequest[]
}

/** The demo fixture plus a second room and any extra records. */
function board(extra: Extra = {}): SwitchboardData {
  const base = createDemoFixture(START)
  return {
    ...base,
    rooms: [...base.rooms, { id: OTHER_ROOM_ID, name: 'Other room', timeZone: 'UTC' }],
    people: [...base.people, ...(extra.people ?? [])],
    members: [...base.members, ...(extra.members ?? [])],
    tasks: [...base.tasks, ...(extra.tasks ?? [])],
    requests: [...base.requests, ...(extra.requests ?? [])],
  }
}

/** Patch one person's membership in the demo room only. */
function withMember(
  data: SwitchboardData,
  personId: string,
  patch: Partial<Member>,
): SwitchboardData {
  return {
    ...data,
    members: data.members.map((m) =>
      m.roomId === DEMO_ROOM_ID && m.personId === personId ? { ...m, ...patch } : m,
    ),
  }
}

function match(
  data: SwitchboardData,
  requestId = 'req-deck',
  now = START,
  viewerId: string = meera,
): HelperMatch[] {
  return matchHelpers(data, { requestId, viewerId, now })
}

const names = (matches: HelperMatch[]) => matches.map((m) => m.displayName)

describe('Ravi fixture', () => {
  it("matches only Ravi for Meera's pitch-review ask on the Client demo deck", () => {
    expect(match(board({ requests: [deckAsk()] }))).toEqual([
      {
        personId: ravi,
        displayName: 'Ravi',
        skill: 'pitch-review',
        availableUntil: WINDOW_END,
        minutesLeft: 15,
        reason: 'Ravi has pitch-review and is available for 15 more min.',
        reciprocal: null,
      },
    ])
  })

  it('keeps the contract facts', () => {
    const data = createDemoFixture(START)
    const inRoom = (id: string) => data.members.find((m) => m.personId === id)
    const meeraMember = inRoom(meera)

    expect(data.tasks).toEqual([
      expect.objectContaining({
        title: 'Client demo deck',
        ownerId: meera,
        dueAt: START + 90 * MINUTE_MS,
      }),
    ])
    expect(inRoom(tara)).toMatchObject({ skills: ['pitch-review'], focus: true })
    expect(meeraMember?.skills).toEqual(['api-debugging'])
    expect(meeraMember !== undefined && isAvailable(meeraMember, START)).toBe(true)
    expect(data.requests).toEqual([])
  })
})

describe('exact skill tags', () => {
  it('normalizes case, spaces and underscores into a canonical key', () => {
    expect(normalizeSkillTag('  Pitch_Review ')).toBe('pitch-review')
    expect(toSkillKey('PITCH   review')).toBe('pitch-review')
    expect(toSkillKey('pitch')).toBeNull()
    expect(toSkillKey('pitch-reviews')).toBeNull()
  })

  it('does not match a near-miss tag', () => {
    const data = board({
      people: [KAI],
      members: [member(KAI.id, { skills: ['pitch-writing'] })],
      requests: [deckAsk()],
    })

    expect(names(match(data))).toEqual(['Ravi'])
  })
})

describe('availability expiry', () => {
  const data = board({ requests: [deckAsk()] })

  it('keeps a helper until the last millisecond of the window', () => {
    const matches = match(data, 'req-deck', WINDOW_END - 1)

    expect(names(matches)).toEqual(['Ravi'])
    expect(matches[0]?.minutesLeft).toBe(1)
  })

  it('drops a helper whose window ends at or before now', () => {
    expect(match(data, 'req-deck', WINDOW_END)).toEqual([])
    expect(match(data, 'req-deck', WINDOW_END + 1)).toEqual([])
  })

  it('drops a helper with availability off', () => {
    expect(match(withMember(data, ravi, { availableUntil: null }))).toEqual([])
  })
})

describe('focus', () => {
  it('skips a member in Focus even inside an open window', () => {
    const data = withMember(board({ requests: [deckAsk()] }), ravi, { focus: true })

    expect(match(data)).toEqual([])
  })

  it('skips Tara for Focus alone when her window is open', () => {
    const data = withMember(board({ requests: [deckAsk()] }), tara, {
      availableUntil: WINDOW_END,
    })

    expect(names(match(data))).toEqual(['Ravi'])
  })
})

describe('rooms', () => {
  it('never matches a member of another room', () => {
    const data = board({
      people: [OMAR],
      members: [member(OMAR.id, { roomId: OTHER_ROOM_ID })],
      requests: [deckAsk()],
    })

    expect(names(match(data))).toEqual(['Ravi'])
  })

  it("uses only the person's membership in the request room", () => {
    const data = withMember(
      board({ members: [member(ravi, { roomId: OTHER_ROOM_ID })], requests: [deckAsk()] }),
      ravi,
      { focus: true },
    )

    expect(match(data)).toEqual([])
  })

  it('hides room and direct asks from a room-external actor', () => {
    const directToOutsider = deckAsk({
      id: 'req-direct',
      visibility: { kind: 'direct', recipientId: OMAR.id },
    })
    const data = board({
      people: [OMAR],
      members: [member(OMAR.id, { roomId: OTHER_ROOM_ID })],
      requests: [deckAsk(), directToOutsider],
    })

    expect(viewRequest(data, OMAR.id, 'req-deck')).toBeNull()
    expect(viewRequest(data, OMAR.id, 'req-direct')).toBeNull()
    expect(match(data, 'req-deck', START, OMAR.id)).toEqual([])
    expect(match(data, 'req-direct')).toEqual([])
  })
})

describe('direct asks', () => {
  const direct = deckAsk({
    id: 'req-direct',
    visibility: { kind: 'direct', recipientId: ravi },
  })
  const data = board({ people: [KAI], members: [member(KAI.id)], requests: [direct] })

  it('can be viewed by the author and the named recipient only', () => {
    expect(viewRequest(data, meera, 'req-direct')).toEqual(direct)
    expect(viewRequest(data, ravi, 'req-direct')).toEqual(direct)
    expect(viewRequest(data, tara, 'req-direct')).toBeNull()
    expect(viewRequest(data, KAI.id, 'req-direct')).toBeNull()
  })

  it('matches the named recipient only', () => {
    expect(match(data, 'req-direct')).toEqual([
      expect.objectContaining({
        personId: ravi,
        reason:
          'Ravi is the named recipient, has pitch-review and is available for 15 more min.',
      }),
    ])
    expect(match(data, 'req-direct', START, KAI.id)).toEqual([])
  })

  it('matches nobody when the named recipient is not eligible', () => {
    const toTara = deckAsk({
      id: 'req-tara',
      visibility: { kind: 'direct', recipientId: tara },
    })
    const withTara = board({ people: [KAI], members: [member(KAI.id)], requests: [toTara] })

    expect(match(withTara, 'req-tara')).toEqual([])
  })
})

describe('stable order', () => {
  it('sorts by time left, then name, then ID, whatever the input order', () => {
    const data = board({
      people: [
        { id: 'person-zoe', displayName: 'Zoe' },
        { id: 'person-ana-2', displayName: 'Ana' },
        { id: 'person-ana-1', displayName: 'ana' },
        KAI,
      ],
      members: [
        member('person-zoe'),
        member('person-ana-2'),
        member('person-ana-1'),
        member(KAI.id, { availableUntil: START + 30 * MINUTE_MS }),
      ],
      requests: [deckAsk()],
    })
    const reversed: SwitchboardData = {
      ...data,
      people: [...data.people].reverse(),
      members: [...data.members].reverse(),
    }
    const expected = [KAI.id, 'person-ana-1', 'person-ana-2', ravi, 'person-zoe']

    expect(match(data).map((m) => m.personId)).toEqual(expected)
    expect(match(reversed).map((m) => m.personId)).toEqual(expected)
  })
})

describe('two-way hint', () => {
  const raviTask: Task = {
    id: 'task-login-api',
    roomId: DEMO_ROOM_ID,
    title: 'Login API fix',
    ownerId: ravi,
    dueAt: START + 60 * MINUTE_MS,
    status: 'open',
  }
  const raviAsk = (overrides: Partial<HelpRequest> = {}): HelpRequest => ({
    id: 'req-ravi-api',
    roomId: DEMO_ROOM_ID,
    taskId: raviTask.id,
    authorId: ravi,
    skill: 'api-debugging',
    ask: 'Login returns 500. A second pair of eyes?',
    visibility: { kind: 'room' },
    status: 'open',
    durationMinutes: 15,
    createdAt: START + MINUTE_MS,
    nextStep: null,
    resolvedAt: null,
    ...overrides,
  })

  it('labels a candidate whose open ask the requester can see and help with', () => {
    const data = board({ tasks: [raviTask], requests: [deckAsk(), raviAsk()] })

    expect(match(data)[0]?.reciprocal).toEqual({
      requestId: 'req-ravi-api',
      skill: 'api-debugging',
      label: 'Two-way: Ravi also needs api-debugging, which Meera can help with.',
    })
  })

  it('gives no hint for a hidden ask and keeps one-way matching the same', () => {
    const hidden = raviAsk({ visibility: { kind: 'direct', recipientId: tara } })
    const matches = match(board({ tasks: [raviTask], requests: [deckAsk(), hidden] }))

    expect(names(matches)).toEqual(['Ravi'])
    expect(matches[0]?.reciprocal).toBeNull()
  })

  it('never makes an ineligible member eligible', () => {
    const taraAsk = raviAsk({ id: 'req-tara-api', authorId: tara })
    const data = board({ tasks: [raviTask], requests: [deckAsk(), taraAsk] })

    expect(names(match(data))).toEqual(['Ravi'])
  })
})
