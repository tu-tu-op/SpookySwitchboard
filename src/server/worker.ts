import { readFileSync } from 'node:fs'
import { readOrUpdateBoard } from './boardStore.ts'
import type { Person } from '../domain/types.ts'

const filename = process.argv[2]
if (filename === undefined) throw new Error('Missing board database path.')

// The Gateway supplies the verified person separately from the client command.
const { person, write } = JSON.parse(readFileSync(0, 'utf8')) as {
  person: Person
  write?: { id: string; command: unknown }
}
process.stdout.write(JSON.stringify(readOrUpdateBoard(filename, person, write)))
