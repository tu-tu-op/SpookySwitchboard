import { AVAILABILITY_WINDOW_MS, MINUTE_MS } from '../domain/availability.ts'
import { createRequest } from '../domain/transitions.ts'
import type { SwitchboardData, Timestamp } from '../domain/types.ts'

// Fictional demo data. Built from one start time so tests can pin the clock.

export const DEMO_ROOM_ID = 'room-demo'
export const DEMO_TASK_ID = 'task-client-demo-deck'
/** The demo board shows times in India Standard Time. */
export const DEMO_TIME_ZONE = 'Asia/Kolkata'
export const DEMO_PEOPLE = {
  meera: 'person-meera',
  ravi: 'person-ravi',
  tara: 'person-tara',
} as const

export function createDemoFixture(start: Timestamp): SwitchboardData {
  const windowEnd = start + AVAILABILITY_WINDOW_MS

  return {
    rooms: [{ id: DEMO_ROOM_ID, name: 'Demo room', timeZone: DEMO_TIME_ZONE }],
    people: [
      { id: DEMO_PEOPLE.meera, displayName: 'Meera' },
      { id: DEMO_PEOPLE.ravi, displayName: 'Ravi' },
      { id: DEMO_PEOPLE.tara, displayName: 'Tara' },
    ],
    members: [
      {
        roomId: DEMO_ROOM_ID,
        personId: DEMO_PEOPLE.meera,
        skills: ['api-debugging'],
        availableUntil: windowEnd,
        focus: false,
      },
      {
        roomId: DEMO_ROOM_ID,
        personId: DEMO_PEOPLE.ravi,
        skills: ['pitch-review'],
        availableUntil: windowEnd,
        focus: false,
      },
      // Tara is the fictional third reviewer, in Focus.
      {
        roomId: DEMO_ROOM_ID,
        personId: DEMO_PEOPLE.tara,
        skills: ['pitch-review'],
        availableUntil: null,
        focus: true,
      },
    ],
    tasks: [
      {
        id: DEMO_TASK_ID,
        roomId: DEMO_ROOM_ID,
        title: 'Client demo deck',
        ownerId: DEMO_PEOPLE.meera,
        dueAt: start + 90 * MINUTE_MS,
        status: 'open',
      },
    ],
    requests: [],
    connections: [],
  }
}

export const DEMO_REQUEST_ID = 'req-deck'

/**
 * The board the browser demo starts from: the fixture plus Meera's open
 * pitch-review ask (the ghost), made through the validated transition.
 * Due time and offers count from `start`, the moment of load or reset.
 */
export function createDemoBoard(start: Timestamp): SwitchboardData {
  const result = createRequest(createDemoFixture(start), {
    actorId: DEMO_PEOPLE.meera,
    now: start,
    newId: () => DEMO_REQUEST_ID,
    taskId: DEMO_TASK_ID,
    skill: 'pitch-review',
    ask: 'Can someone check my pitch flow before the client demo?',
    visibility: { kind: 'room' },
    durationMinutes: 15,
  })
  if (result.outcome !== 'applied') throw new Error(result.message)
  return result.data
}
