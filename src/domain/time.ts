import type { Timestamp } from './types.ts'

// Due times are stored as instants (epoch ms, UTC). The board shows and edits
// them as wall-clock time in the room's IANA time zone.

interface WallTime {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

function wallTimeIn(instant: Timestamp, timeZone: string): WallTime {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value)
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  }
}

/** Milliseconds the zone is ahead of UTC at that instant. */
function offsetAt(instant: Timestamp, timeZone: string): number {
  const wall = wallTimeIn(instant, timeZone)
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second)
  return asUtc - Math.floor(instant / 1000) * 1000
}

const pad = (value: number) => String(value).padStart(2, '0')

/** 'YYYY-MM-DDTHH:mm' in the zone: the value format of <input type="datetime-local">. */
export function toZonedInputValue(instant: Timestamp, timeZone: string): string {
  const wall = wallTimeIn(instant, timeZone)
  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}T${pad(wall.hour)}:${pad(wall.minute)}`
}

/** Reads 'YYYY-MM-DDTHH:mm' as wall time in the zone. NaN when it is not a real time. */
export function fromZonedInputValue(value: string, timeZone: string): Timestamp {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim())
  if (match === null) return Number.NaN
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0] = match.slice(1).map(Number)
  const asUtc = Date.UTC(year, month - 1, day, hour, minute)
  const check = new Date(asUtc)
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day || hour > 23 || minute > 59) {
    return Number.NaN
  }
  const first = asUtc - offsetAt(asUtc, timeZone)
  return asUtc - offsetAt(first, timeZone)
}

/** For example "Sat 5 Dec, 01:30 GMT+5:30" for Asia/Kolkata in Edge 158. */
export function formatInZone(instant: Timestamp, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'short',
  }).format(instant)
}
