// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { BoardCommand } from '../domain/boardCommands.ts'
import type { Person } from '../domain/types.ts'
import { readOrUpdateBoard } from './boardStore.ts'

const now = () => Date.UTC(2026, 11, 5)
const author = { id: 'crew-author', displayName: 'Meera' }
const helper = { id: 'crew-helper', displayName: 'Ravi' }
const third = { id: 'crew-third', displayName: 'Tara' }
let directory: string
let database: string
let action: number

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'haunted-board-test-'))
  database = join(directory, 'board.sqlite3')
  action = 0
})
afterEach(() => rmSync(directory, { recursive: true, force: true }))

function send(person: Person, command: BoardCommand, id = String(++action)) {
  return readOrUpdateBoard(database, person, { id, command }, now)
}

describe('Crew shared room', () => {
  it('persists a direct handoff and returns it only to its two participants', () => {
    readOrUpdateBoard(database, third)
    send(helper, { type: 'skills', skills: ['pitch-review'] })
    send(helper, { type: 'availability', on: true })
    const { view: taskView } = send(author, { type: 'add-task', title: 'Client demo deck', dueAt: now() + 5_400_000 })
    const taskId = taskView.data.tasks[0].id
    const { view: askView } = send(author, {
      type: 'post-ask', taskId, ask: 'Check the opening slide', skill: 'pitch-review', durationMinutes: 15,
      recipientId: helper.id,
    })
    const requestId = askView.data.requests[0].id
    const { view: inviteView } = send(author, { type: 'invite', requestId, helperId: helper.id })
    const connectionId = inviteView.data.connections[0].id
    const outsiderAttempt = send(third, { type: 'accept', connectionId })
    expect(outsiderAttempt.feedback).toEqual({ outcome: 'rejected', message: 'That item is no longer available to you.' })
    expect(outsiderAttempt.view.data.connections).toEqual([])

    expect(send(helper, { type: 'accept', connectionId }).view.data.requests[0].status).toBe('connected')
    expect(send(author, { type: 'record', requestId, nextStep: 'Lead with the customer quote' }).feedback?.outcome).toBe('applied')

    expect(readOrUpdateBoard(database, helper).view.data.requests[0].nextStep).toBe('Lead with the customer quote')
    const outsiderView = readOrUpdateBoard(database, third).view
    expect(outsiderView.data.tasks[0].title).toBe('Client demo deck')
    expect(outsiderView.data.requests).toEqual([])
    expect(outsiderView.data.connections).toEqual([])
  })

  it('deduplicates saved actions and prevents an input actor from overriding the authenticated actor', () => {
    const command = { type: 'add-task', title: 'Check the release', dueAt: now() + 3_600_000 } as const
    const first = send(author, command, 'one-write')
    const retry = send(author, command, 'one-write')
    expect(retry).toEqual(first)
    expect(retry.view.data.tasks).toHaveLength(1)

    const forged = { type: 'edit-task', actorId: author.id, title: 'Wrong edit',
      taskId: first.view.data.tasks[0].id, dueAt: command.dueAt, status: 'done' } as const
    expect(send(third, forged).feedback?.outcome).toBe('rejected')
    expect(readOrUpdateBoard(database, author).view.data.tasks[0].title).toBe(command.title)
  })
})
