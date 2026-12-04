import { describe, expect, it } from 'vitest'
import {
  createDemoFixture,
  DEMO_PEOPLE,
  DEMO_ROOM_ID,
  DEMO_TASK_ID,
} from '../data/fixture.ts'
import { MINUTE_MS } from './availability.ts'
import {
  acceptInvitation,
  cancelConnection,
  createRequest,
  declineInvitation,
  resolveRequest,
  sendInvitation,
  setFocus,
  withdrawRequest,
  type TransitionResult,
} from './transitions.ts'
import type { SwitchboardData } from './types.ts'

const START = Date.UTC(2026, 11, 4, 18, 0)
const { meera, ravi, tara } = DEMO_PEOPLE
const KAI = 'person-kai'
const REQ = 'req-1'
const CONN = 'conn-1'
const at = (minutes: number) => START + minutes * MINUTE_MS

/** Unwrap an applied result. Fails with the result's own message otherwise. */
function applied(result: TransitionResult): SwitchboardData {
  expect(result.outcome, result.message).toBe('applied')
  return result.data
}

/** A rejection must hand back the very same data object. */
function expectRejected(result: TransitionResult, before: SwitchboardData, code: string) {
  expect(result).toMatchObject({ outcome: 'rejected', code })
  expect(result.data).toBe(before)
}

/** Demo fixture plus Kai (pitch-review, available) and Meera's open deck request. */
function openRequest(): SwitchboardData {
  const base = createDemoFixture(START)
  const data: SwitchboardData = {
    ...base,
    people: [...base.people, { id: KAI, displayName: 'Kai' }],
    members: [
      ...base.members,
      {
        roomId: DEMO_ROOM_ID,
        personId: KAI,
        skills: ['pitch-review'],
        availableUntil: at(15),
        focus: false,
      },
    ],
  }
  return applied(
    createRequest(data, {
      actorId: meera,
      now: START,
      newId: () => REQ,
      taskId: DEMO_TASK_ID,
      skill: ' Pitch Review ',
      ask: '  Can someone check my pitch flow?  ',
      visibility: { kind: 'room' },
      durationMinutes: 15,
    }),
  )
}

function invited(): SwitchboardData {
  return applied(
    sendInvitation(openRequest(), {
      actorId: meera,
      now: START,
      newId: () => CONN,
      requestId: REQ,
      helperId: ravi,
    }),
  )
}

function connected(): SwitchboardData {
  return applied(acceptInvitation(invited(), { actorId: ravi, now: at(1), connectionId: CONN }))
}

const requestOf = (data: SwitchboardData) => data.requests.find((r) => r.id === REQ)
const connectionOf = (data: SwitchboardData, id = CONN) =>
  data.connections.find((c) => c.id === id)
const deckOf = (data: SwitchboardData) => data.tasks.find((t) => t.id === DEMO_TASK_ID)
const activeIds = (data: SwitchboardData) =>
  data.connections
    .filter((c) => c.status === 'invited' || c.status === 'accepted')
    .map((c) => c.id)

describe('happy path', () => {
  it('asks, invites, accepts and resolves with the next step on the task', () => {
    expect(requestOf(openRequest())).toEqual({
      id: REQ,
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
    })

    const pending = invited()
    expect(requestOf(pending)?.status).toBe('pending')
    expect(connectionOf(pending)).toEqual({
      id: CONN,
      roomId: DEMO_ROOM_ID,
      requestId: REQ,
      helperId: ravi,
      status: 'invited',
      invitedAt: START,
      respondedAt: null,
    })

    const linked = connected()
    expect(requestOf(linked)?.status).toBe('connected')
    expect(connectionOf(linked)).toMatchObject({ status: 'accepted', respondedAt: at(1) })

    const done = applied(
      resolveRequest(linked, {
        actorId: meera,
        now: at(5),
        requestId: REQ,
        nextStep: 'Cut slide 4.',
      }),
    )
    expect(requestOf(done)).toMatchObject({
      status: 'resolved',
      nextStep: 'Cut slide 4.',
      resolvedAt: at(5),
    })
    expect(connectionOf(done)?.status).toBe('completed')
    expect(activeIds(done)).toEqual([])
    // The task itself does not change. The next step lives on the request.
    expect(deckOf(done)).toEqual(deckOf(linked))
  })
})

describe('second invitation', () => {
  it('allows one pending invitation per request', () => {
    const before = invited()
    for (const helperId of [KAI, ravi]) {
      expectRejected(
        sendInvitation(before, {
          actorId: meera,
          now: START,
          newId: () => 'conn-2',
          requestId: REQ,
          helperId,
        }),
        before,
        'invalid-state',
      )
    }
    expect(activeIds(before)).toEqual([CONN])
  })

  it('refuses a helper the matcher does not offer', () => {
    const before = openRequest()
    expectRejected(
      sendInvitation(before, {
        actorId: meera,
        now: START,
        newId: () => CONN,
        requestId: REQ,
        helperId: tara,
      }),
      before,
      'not-eligible',
    )
  })
})

describe('wrong actor', () => {
  it('leaves the state unchanged for an unrelated actor', () => {
    const before = invited()
    expectRejected(
      acceptInvitation(before, { actorId: tara, now: at(1), connectionId: CONN }),
      before,
      'forbidden',
    )
    expectRejected(
      acceptInvitation(before, { actorId: meera, now: at(1), connectionId: CONN }),
      before,
      'forbidden',
    )
    expectRejected(
      declineInvitation(before, { actorId: KAI, now: at(1), connectionId: CONN }),
      before,
      'forbidden',
    )

    const open = openRequest()
    expectRejected(
      sendInvitation(open, {
        actorId: ravi,
        now: START,
        newId: () => CONN,
        requestId: REQ,
        helperId: KAI,
      }),
      open,
      'forbidden',
    )
  })
})

describe('eligibility recheck at acceptance', () => {
  it('closes the invitation when the helper turns Focus on before accepting', () => {
    const focused = applied(
      setFocus(invited(), { actorId: ravi, now: at(1), roomId: DEMO_ROOM_ID, on: true }),
    )
    const result = acceptInvitation(focused, { actorId: ravi, now: at(2), connectionId: CONN })

    expect(result.outcome).toBe('invitation-closed')
    expect(result.message).toBe(
      'Ravi is in Focus now. The invitation closed and the request is open again.',
    )
    expect(connectionOf(result.data)?.status).toBe('stale')
    expect(requestOf(result.data)?.status).toBe('open')
    expect(activeIds(result.data)).toEqual([])
  })

  it('also closes it when the window ended or the helper left the room', () => {
    const expired = acceptInvitation(invited(), {
      actorId: ravi,
      now: at(15),
      connectionId: CONN,
    })
    expect(expired.outcome).toBe('invitation-closed')
    expect(expired.message).toBe(
      'Ravi is no longer available. The invitation closed and the request is open again.',
    )

    const before = invited()
    const left: SwitchboardData = {
      ...before,
      members: before.members.filter((m) => m.personId !== ravi),
    }
    const gone = acceptInvitation(left, { actorId: ravi, now: at(1), connectionId: CONN })
    expect(gone.outcome).toBe('invitation-closed')
    expect(gone.message).toBe(
      'Ravi is no longer in this room. The invitation closed and the request is open again.',
    )
  })
})

describe('decline and retry', () => {
  it('reopens on decline, rejects repeat answers and allows a fresh invitation', () => {
    const declined = applied(
      declineInvitation(invited(), { actorId: ravi, now: at(1), connectionId: CONN }),
    )
    expect(connectionOf(declined)).toMatchObject({ status: 'declined', respondedAt: at(1) })
    expect(requestOf(declined)?.status).toBe('open')

    expectRejected(
      declineInvitation(declined, { actorId: ravi, now: at(2), connectionId: CONN }),
      declined,
      'invalid-state',
    )
    expectRejected(
      acceptInvitation(declined, { actorId: ravi, now: at(2), connectionId: CONN }),
      declined,
      'invalid-state',
    )

    const again = applied(
      sendInvitation(declined, {
        actorId: meera,
        now: at(3),
        newId: () => 'conn-2',
        requestId: REQ,
        helperId: ravi,
      }),
    )
    expect(requestOf(again)?.status).toBe('pending')
    expect(activeIds(again)).toEqual(['conn-2'])
  })
})

describe('cancel', () => {
  it('lets the requester cancel a pending invitation, but not the invited helper', () => {
    const before = invited()
    expectRejected(
      cancelConnection(before, { actorId: ravi, now: at(1), connectionId: CONN }),
      before,
      'forbidden',
    )

    const canceled = applied(
      cancelConnection(before, { actorId: meera, now: at(1), connectionId: CONN }),
    )
    expect(connectionOf(canceled)?.status).toBe('canceled')
    expect(requestOf(canceled)?.status).toBe('open')
  })

  it('lets the requester or the connected helper cancel a connection', () => {
    for (const actorId of [meera, ravi]) {
      const canceled = applied(
        cancelConnection(connected(), { actorId, now: at(2), connectionId: CONN }),
      )
      expect(connectionOf(canceled)?.status).toBe('canceled')
      expect(requestOf(canceled)?.status).toBe('open')
      expect(activeIds(canceled)).toEqual([])
    }

    const before = connected()
    expectRejected(
      cancelConnection(before, { actorId: tara, now: at(2), connectionId: CONN }),
      before,
      'forbidden',
    )
  })
})

describe('next step text', () => {
  it('rejects a blank next step and trims a real one', () => {
    const before = connected()
    expectRejected(
      resolveRequest(before, { actorId: meera, now: at(2), requestId: REQ, nextStep: ' \n\t ' }),
      before,
      'invalid-input',
    )

    const done = applied(
      resolveRequest(before, {
        actorId: meera,
        now: at(2),
        requestId: REQ,
        nextStep: '   Cut slide 4.   ',
      }),
    )
    expect(requestOf(done)?.nextStep).toBe('Cut slide 4.')
  })

  it('resolves an open request, but not one with a pending invitation', () => {
    const done = applied(
      resolveRequest(openRequest(), {
        actorId: meera,
        now: at(2),
        requestId: REQ,
        nextStep: 'Rehearse once more.',
      }),
    )
    expect(requestOf(done)?.status).toBe('resolved')
    expect(done.connections).toEqual([])

    const pending = invited()
    expectRejected(
      resolveRequest(pending, { actorId: meera, now: at(2), requestId: REQ, nextStep: 'Ship it.' }),
      pending,
      'invalid-state',
    )
  })
})

describe('requester-only closure', () => {
  it('lets only the requester resolve or withdraw', () => {
    const before = connected()
    for (const actorId of [ravi, tara, KAI]) {
      expectRejected(
        resolveRequest(before, { actorId, now: at(2), requestId: REQ, nextStep: 'Ship it.' }),
        before,
        'forbidden',
      )
      expectRejected(
        withdrawRequest(before, { actorId, now: at(2), requestId: REQ }),
        before,
        'forbidden',
      )
    }
  })

  it('cancels the active connection on withdraw and leaves the task alone', () => {
    const before = connected()
    const withdrawn = applied(withdrawRequest(before, { actorId: meera, now: at(2), requestId: REQ }))

    expect(requestOf(withdrawn)?.status).toBe('withdrawn')
    expect(connectionOf(withdrawn)?.status).toBe('canceled')
    expect(deckOf(withdrawn)).toEqual(deckOf(before))
  })
})

describe('late retry', () => {
  it('cannot reopen a resolved request or add active records', () => {
    const done = applied(
      resolveRequest(connected(), {
        actorId: meera,
        now: at(3),
        requestId: REQ,
        nextStep: 'Cut slide 4.',
      }),
    )

    expectRejected(
      acceptInvitation(done, { actorId: ravi, now: at(4), connectionId: CONN }),
      done,
      'invalid-state',
    )
    expectRejected(
      resolveRequest(done, {
        actorId: meera,
        now: at(4),
        requestId: REQ,
        nextStep: 'Something else.',
      }),
      done,
      'invalid-state',
    )
    expectRejected(
      withdrawRequest(done, { actorId: meera, now: at(4), requestId: REQ }),
      done,
      'invalid-state',
    )
    expectRejected(
      cancelConnection(done, { actorId: ravi, now: at(4), connectionId: CONN }),
      done,
      'invalid-state',
    )
    expectRejected(
      sendInvitation(done, {
        actorId: meera,
        now: at(4),
        newId: () => 'conn-2',
        requestId: REQ,
        helperId: KAI,
      }),
      done,
      'invalid-state',
    )
    expect(requestOf(done)?.nextStep).toBe('Cut slide 4.')
    expect(activeIds(done)).toEqual([])
  })

  it('cannot accept after the requester withdrew', () => {
    const withdrawn = applied(
      withdrawRequest(invited(), { actorId: meera, now: at(1), requestId: REQ }),
    )
    expect(connectionOf(withdrawn)?.status).toBe('canceled')

    expectRejected(
      acceptInvitation(withdrawn, { actorId: ravi, now: at(2), connectionId: CONN }),
      withdrawn,
      'invalid-state',
    )
    expect(requestOf(withdrawn)?.status).toBe('withdrawn')
  })
})

describe('create request checks', () => {
  it('rejects unknown skills, blank asks, bad recipients and outsiders', () => {
    const before = createDemoFixture(START)
    const input = {
      actorId: meera,
      now: START,
      newId: () => REQ,
      taskId: DEMO_TASK_ID,
      skill: 'pitch-review',
      ask: 'Check my flow?',
      visibility: { kind: 'room' } as const,
      durationMinutes: 15,
    }

    expectRejected(createRequest(before, { ...input, skill: 'pitch' }), before, 'invalid-input')
    expectRejected(createRequest(before, { ...input, durationMinutes: 7 }), before, 'invalid-input')
    expectRejected(createRequest(before, { ...input, ask: '   ' }), before, 'invalid-input')
    expectRejected(
      createRequest(before, { ...input, visibility: { kind: 'direct', recipientId: meera } }),
      before,
      'invalid-input',
    )
    expectRejected(
      createRequest(before, { ...input, actorId: 'person-outsider' }),
      before,
      'forbidden',
    )
  })
})
