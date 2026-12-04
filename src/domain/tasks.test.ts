import { describe, expect, it } from 'vitest'
import {
  createDemoBoard,
  createDemoFixture,
  DEMO_PEOPLE,
  DEMO_ROOM_ID,
  DEMO_TASK_ID,
} from '../data/fixture.ts'
import { MINUTE_MS } from './availability.ts'
import { matchHelpers, visibleNextSteps } from './selectors.ts'
import { fromZonedInputValue, toZonedInputValue } from './time.ts'
import {
  acceptInvitation,
  createRequest,
  createTask,
  resolveRequest,
  sendInvitation,
  setSkills,
  updateTask,
  type TransitionResult,
} from './transitions.ts'
import type { SwitchboardData } from './types.ts'

const START = Date.UTC(2026, 11, 4, 18, 0)
const { meera, ravi, tara } = DEMO_PEOPLE
const at = (minutes: number) => START + minutes * MINUTE_MS

function applied(result: TransitionResult): SwitchboardData {
  expect(result.outcome, result.message).toBe('applied')
  return result.data
}

function expectRejected(result: TransitionResult, before: SwitchboardData, code: string) {
  expect(result).toMatchObject({ outcome: 'rejected', code })
  expect(result.data).toBe(before)
}

describe('own tasks', () => {
  const base = createDemoFixture(START)
  const input = {
    actorId: ravi,
    now: START,
    newId: () => 'task-2',
    roomId: DEMO_ROOM_ID,
    title: '  Rehearse the demo  ',
    dueAt: at(45),
  }

  it('makes the actor the owner, trims the title and starts open', () => {
    expect(applied(createTask(base, input)).tasks.at(-1)).toEqual({
      id: 'task-2',
      roomId: DEMO_ROOM_ID,
      title: 'Rehearse the demo',
      ownerId: ravi,
      dueAt: at(45),
      status: 'open',
    })
  })

  it('rejects a blank title, a bad or past due time, and an outsider', () => {
    expectRejected(createTask(base, { ...input, title: '   ' }), base, 'invalid-input')
    expectRejected(createTask(base, { ...input, dueAt: Number.NaN }), base, 'invalid-input')
    expectRejected(createTask(base, { ...input, dueAt: START }), base, 'invalid-input')
    expectRejected(createTask(base, { ...input, actorId: 'person-outsider' }), base, 'forbidden')
  })

  it('lets only the owner edit the title, due time and state', () => {
    const edit = { now: START, taskId: DEMO_TASK_ID }
    expectRejected(updateTask(base, { ...edit, actorId: ravi, status: 'done' }), base, 'forbidden')
    expectRejected(updateTask(base, { ...edit, actorId: meera, title: ' ' }), base, 'invalid-input')
    expectRejected(
      updateTask(base, { ...edit, actorId: meera, dueAt: Number.NaN }),
      base,
      'invalid-input',
    )

    const edited = applied(
      updateTask(base, {
        ...edit,
        actorId: meera,
        title: 'Client demo deck v2',
        dueAt: at(120),
        status: 'done',
      }),
    )
    expect(edited.tasks[0]).toEqual({
      ...base.tasks[0],
      title: 'Client demo deck v2',
      dueAt: at(120),
      status: 'done',
    })
  })

  it('takes no new asks on a done task', () => {
    const done = applied(
      updateTask(base, { actorId: meera, now: START, taskId: DEMO_TASK_ID, status: 'done' }),
    )
    expectRejected(
      createRequest(done, {
        actorId: meera,
        now: START,
        newId: () => 'req-x',
        taskId: DEMO_TASK_ID,
        skill: 'pitch-review',
        ask: 'Check it?',
        durationMinutes: 15,
        visibility: { kind: 'room' },
      }),
      done,
      'invalid-state',
    )
  })
})

describe('next step visibility', () => {
  it("shows a direct ask's next step only to its author and recipient", () => {
    const base = createDemoFixture(START)
    const asked = applied(
      createRequest(base, {
        actorId: meera,
        now: START,
        newId: () => 'req-direct',
        taskId: DEMO_TASK_ID,
        skill: 'pitch-review',
        ask: 'Rate my opening?',
        durationMinutes: 10,
        visibility: { kind: 'direct', recipientId: ravi },
      }),
    )
    const invited = applied(
      sendInvitation(asked, {
        actorId: meera,
        now: START,
        newId: () => 'conn-1',
        requestId: 'req-direct',
        helperId: ravi,
      }),
    )
    const linked = applied(acceptInvitation(invited, { actorId: ravi, now: at(1), connectionId: 'conn-1' }))
    const done = applied(
      resolveRequest(linked, {
        actorId: meera,
        now: at(2),
        requestId: 'req-direct',
        nextStep: 'Use the quiet intro',
      }),
    )

    const steps = (viewer: string) =>
      visibleNextSteps(done, viewer, DEMO_TASK_ID).map((step) => step.nextStep)
    expect(steps(meera)).toEqual(['Use the quiet intro'])
    expect(steps(ravi)).toEqual(['Use the quiet intro'])
    expect(steps(tara)).toEqual([])
    expect(steps('person-outsider')).toEqual([])
    expect(done.tasks).toEqual(base.tasks)
  })
})

describe('offered skills', () => {
  it('saves canonical skills, refuses unknown ones, and feeds discovery', () => {
    const board = createDemoBoard(START)
    const mine = { actorId: meera, now: START, roomId: DEMO_ROOM_ID }
    expectRejected(setSkills(board, { ...mine, skills: ['juggling'] }), board, 'invalid-input')

    const updated = applied(setSkills(board, { ...mine, skills: ['Pitch Review', 'api-debugging'] }))
    expect(updated.members.find((m) => m.personId === meera)?.skills).toEqual([
      'api-debugging',
      'pitch-review',
    ])

    const asked = applied(
      createRequest(updated, {
        actorId: ravi,
        now: START,
        newId: () => 'req-ravi',
        taskId: DEMO_TASK_ID,
        skill: 'pitch-review',
        ask: 'Second opinion?',
        durationMinutes: 5,
        visibility: { kind: 'room' },
      }),
    )
    const names = matchHelpers(asked, { requestId: 'req-ravi', viewerId: ravi, now: START }).map(
      (match) => match.displayName,
    )
    expect(names).toEqual(['Meera'])
  })
})

describe('board time zone', () => {
  it('stores instants and reads datetime-local values in the board zone', () => {
    expect(fromZonedInputValue('2026-12-05T18:30', 'Asia/Kolkata')).toBe(Date.UTC(2026, 11, 5, 13, 0))
    expect(toZonedInputValue(Date.UTC(2026, 11, 5, 13, 0), 'Asia/Kolkata')).toBe('2026-12-05T18:30')
    expect(fromZonedInputValue('2026-07-01T09:00', 'America/New_York')).toBe(
      Date.UTC(2026, 6, 1, 13, 0),
    )
    expect(fromZonedInputValue('2026-02-30T10:00', 'Asia/Kolkata')).toBeNaN()
    expect(fromZonedInputValue('', 'Asia/Kolkata')).toBeNaN()
  })
})
