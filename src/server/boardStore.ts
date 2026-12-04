import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import {
  applyBoardCommand,
  boardForMember,
  isBoardCommand,
  type BoardCommand,
  type BoardFeedback,
  type BoardResponse,
} from '../domain/boardCommands.ts'
import type { Person, SwitchboardData } from '../domain/types.ts'

const ROOM = { id: 'crew-board', name: 'Haunted Switchboard', timeZone: 'Asia/Kolkata' }

interface WriteRequest {
  id: string
  command: unknown
}

const EMPTY_BOARD: SwitchboardData = {
  rooms: [ROOM], people: [], members: [], tasks: [], requests: [], connections: [],
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS switchboard (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    revision INTEGER NOT NULL,
    data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS commands (
    person_id TEXT NOT NULL,
    command_id TEXT NOT NULL,
    feedback TEXT NOT NULL,
    PRIMARY KEY (person_id, command_id)
  );
`

function registerMember(data: SwitchboardData, person: Person): SwitchboardData {
  const existing = data.people.find((item) => item.id === person.id)
  if (existing === undefined) {
    return {
      ...data,
      people: [...data.people, person],
      members: [
        ...data.members,
        { roomId: ROOM.id, personId: person.id, skills: [], availableUntil: null, focus: false },
      ],
    }
  }
  if (existing.displayName === person.displayName) return data
  return { ...data, people: data.people.map((item) => item.id === person.id ? person : item) }
}

function targetIsVisible(data: SwitchboardData, command: BoardCommand): boolean {
  switch (command.type) {
    case 'invite':
    case 'record':
    case 'withdraw':
      return data.requests.some((request) => request.id === command.requestId)
    case 'accept':
    case 'decline':
    case 'cancel':
      return data.connections.some((connection) => connection.id === command.connectionId)
    default:
      return true
  }
}

/** One transaction covers member registration, command deduplication, and state changes. */
export function readOrUpdateBoard(
  filename: string,
  person: Person,
  write?: WriteRequest,
  now = Date.now,
): BoardResponse {
  const db = new DatabaseSync(filename)
  try {
    db.exec('PRAGMA busy_timeout = 3000')
    db.exec(SCHEMA)
    db.exec('BEGIN IMMEDIATE')

    const row = db.prepare('SELECT revision, data FROM switchboard WHERE id = 1').get()
    const previous = row === undefined ? EMPTY_BOARD : JSON.parse(String(row.data)) as SwitchboardData
    let revision = Number(row?.revision ?? 0)
    let data = registerMember(previous, person)
    let feedback: BoardFeedback | undefined

    if (write !== undefined) {
      const stored = db.prepare('SELECT feedback FROM commands WHERE person_id = ? AND command_id = ?')
        .get(person.id, write.id)
      if (stored !== undefined) {
        feedback = JSON.parse(String(stored.feedback)) as BoardFeedback
      } else {
        const command = write.command
        if (!isBoardCommand(command)) {
          feedback = { outcome: 'rejected', message: 'Check the details and try again.' }
        } else if (!targetIsVisible(boardForMember(data, person.id, ROOM.id), command)) {
          feedback = { outcome: 'rejected', message: 'That item is no longer available to you.' }
        } else {
          const result = applyBoardCommand(data, person.id, ROOM.id, now(), randomUUID, command)
          data = result.data
          feedback = { outcome: result.outcome, message: result.message }
        }
        db.prepare('INSERT INTO commands (person_id, command_id, feedback) VALUES (?, ?, ?)')
          .run(person.id, write.id, JSON.stringify(feedback))
      }
    }

    if (data !== previous) {
      revision += 1
      db.prepare(`
        INSERT INTO switchboard (id, revision, data) VALUES (1, ?, ?)
        ON CONFLICT(id) DO UPDATE SET revision = excluded.revision, data = excluded.data
      `).run(revision, JSON.stringify(data))
    }

    db.exec('COMMIT')
    return { view: { actorId: person.id, roomId: ROOM.id, revision, data: boardForMember(data, person.id, ROOM.id) }, feedback }
  } finally {
    db.close()
  }
}
