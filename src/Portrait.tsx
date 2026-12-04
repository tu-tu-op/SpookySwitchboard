import type { ReactElement } from 'react'

/** The original operator artwork, assigned consistently to each Crew person. */
const OPERATOR_PORTRAITS: readonly ReactElement[] = [
  // Meera: bobbed hair, brass headset, rose collar.
  (
    <>
      <rect width="64" height="64" fill="#3b2463" />
      <path d="M10 64c2-14 12-18 22-18s20 4 22 18z" fill="#c9507a" />
      <path d="M13 34c0-16 8-24 19-24s19 8 19 24v10H13z" fill="#1c1030" />
      <ellipse cx="32" cy="32" rx="12" ry="14" fill="#e8b79a" />
      <path d="M20 28c6-2 14-8 14-12 4 4 9 8 10 12-8-3-16-3-24 0z" fill="#1c1030" />
      <circle cx="27" cy="33" r="1.6" fill="#1c1030" />
      <circle cx="37" cy="33" r="1.6" fill="#1c1030" />
      <path d="M28 40q4 3 8 0" stroke="#8a3050" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M17 32v-6a15 15 0 0 1 30 0v6" stroke="#d4a64a" strokeWidth="3" fill="none" />
      <rect x="13" y="30" width="6" height="10" rx="3" fill="#d4a64a" />
      <path d="M16 40q2 8 14 9" stroke="#d4a64a" strokeWidth="2" fill="none" />
      <circle cx="31" cy="49" r="2.4" fill="#d4a64a" />
    </>
  ),
  // Ravi: short hair, round brass glasses, beard, teal jacket.
  (
    <>
      <rect width="64" height="64" fill="#24405a" />
      <path d="M8 64c2-13 13-17 24-17s22 4 24 17z" fill="#2f8f8a" />
      <path d="M26 47l6 8 6-8z" fill="#e9e3f2" />
      <ellipse cx="32" cy="30" rx="13" ry="15" fill="#b9825e" />
      <path d="M19 28c0-12 6-17 13-17s13 5 13 17c-3-6-8-8-13-8s-10 2-13 8z" fill="#17101f" />
      <path d="M20 34c1 12 6 17 12 17s11-5 12-17c-3 5-7 7-12 7s-9-2-12-7z" fill="#17101f" />
      <circle cx="26.5" cy="30" r="4.6" stroke="#d4a64a" strokeWidth="1.8" fill="#ffffff22" />
      <circle cx="37.5" cy="30" r="4.6" stroke="#d4a64a" strokeWidth="1.8" fill="#ffffff22" />
      <path d="M31 30h2" stroke="#d4a64a" strokeWidth="1.8" />
      <circle cx="26.5" cy="30" r="1.4" fill="#17101f" />
      <circle cx="37.5" cy="30" r="1.4" fill="#17101f" />
      <path d="M28 40q4 2.4 8 0" stroke="#f1d2c0" strokeWidth="1.5" fill="none" strokeLinecap="round" />
    </>
  ),
  // Tara: long hair under a hood, crescent moon pin for Focus.
  (
    <>
      <rect width="64" height="64" fill="#4a2a5e" />
      <path d="M6 64c1-16 11-22 26-22s25 6 26 22z" fill="#6c4a9e" />
      <path d="M12 60V30C12 14 21 7 32 7s20 7 20 23v30z" fill="#241338" />
      <ellipse cx="32" cy="32" rx="11" ry="13" fill="#d9a07e" />
      <path d="M21 28c4-7 18-7 22 0-5-3-17-3-22 0z" fill="#241338" />
      <path d="M26 33h4M34 33h4" stroke="#241338" strokeWidth="2" strokeLinecap="round" />
      <path d="M29 40q3 2 6 0" stroke="#8a4a3a" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M46 48a6 6 0 1 0 4 9 5 5 0 0 1-4-9z" fill="#d4a64a" />
    </>
  ),
]

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

/** Decorative: the person's name always sits next to it as text. */
export default function Portrait({ personId, name }: { personId: string; name: string }) {
  const art = /^p_[0-9a-f]{32}$/.test(personId)
    ? OPERATOR_PORTRAITS[Number.parseInt(personId.slice(-6), 16) % OPERATOR_PORTRAITS.length]
    : undefined
  return (
    <span className="portrait" data-person={personId} aria-hidden="true">
      {art === undefined ? (
        <span className="portrait-initials">{initials(name)}</span>
      ) : (
        <svg viewBox="0 0 64 64" width="100%" height="100%" focusable="false">
          {art}
        </svg>
      )}
    </span>
  )
}
