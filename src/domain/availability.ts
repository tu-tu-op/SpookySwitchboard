import type { Member, Timestamp } from './types.ts'

export const MINUTE_MS = 60_000

/** Turning availability on opens a window this long (the write lands in D3). */
export const AVAILABILITY_WINDOW_MS = 15 * MINUTE_MS

/** A member whose availability window is set. */
export type AvailableMember = Member & { availableUntil: Timestamp }

/**
 * Available means Focus is off and the window ends after now.
 * A window that ends at or before now is over.
 */
export function isAvailable(member: Member, now: Timestamp): member is AvailableMember {
  return !member.focus && member.availableUntil !== null && member.availableUntil > now
}

/** Whole minutes left in the window, rounded up. */
export function minutesLeft(member: AvailableMember, now: Timestamp): number {
  return Math.max(0, Math.ceil((member.availableUntil - now) / MINUTE_MS))
}
