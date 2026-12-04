import type { PersonId, SwitchboardData } from '../domain/types.ts'

// Local snapshots for repeatable tests with the fictional board.

export const DEMO_STORAGE_KEY = 'haunted-switchboard:demo'
/** v2 (D5): next steps moved to requests, tasks gained status, rooms a time zone. */
export const DEMO_STORAGE_VERSION = 2

/** The part of Web Storage the demo needs. Tests pass an in-memory one. */
export type DemoStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export interface DemoSnapshot {
  actorId: PersonId
  data: SwitchboardData
}

interface SavedDemo extends DemoSnapshot {
  version: number
}

const COLLECTIONS = ['rooms', 'people', 'members', 'tasks', 'requests', 'connections'] as const

/** The saved demo, or null when nothing is saved, it is unreadable, or its version differs. */
export function loadDemo(storage: DemoStorage): DemoSnapshot | null {
  try {
    const raw = storage.getItem(DEMO_STORAGE_KEY)
    if (raw === null) return null
    const saved = JSON.parse(raw) as Partial<SavedDemo> | null
    if (
      saved === null ||
      typeof saved !== 'object' ||
      saved.version !== DEMO_STORAGE_VERSION ||
      typeof saved.actorId !== 'string' ||
      !hasCollections(saved.data)
    ) {
      return null
    }
    const { actorId, data } = saved
    return data.people.some((person) => person.id === actorId) ? { actorId, data } : null
  } catch {
    return null
  }
}

/** Saves the demo. Returns false when the browser refuses the write. */
export function saveDemo(storage: DemoStorage, snapshot: DemoSnapshot): boolean {
  try {
    const saved: SavedDemo = { version: DEMO_STORAGE_VERSION, ...snapshot }
    storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(saved))
    return true
  } catch {
    return false
  }
}

function hasCollections(data: unknown): data is SwitchboardData {
  return (
    typeof data === 'object' &&
    data !== null &&
    COLLECTIONS.every((key) => Array.isArray((data as Record<string, unknown>)[key]))
  )
}
