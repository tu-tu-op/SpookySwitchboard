import { useState } from 'react'
import App, { CLOCK_TICK_MS } from '../App.tsx'
import { applyBoardCommand, type BoardCommand } from '../domain/boardCommands.ts'
import { loadDemo, saveDemo, type DemoSnapshot, type DemoStorage } from './demoStorage.test-support.ts'
import { createDemoBoard, DEMO_PEOPLE, DEMO_ROOM_ID } from './fixture.ts'

export { CLOCK_TICK_MS }

export default function DemoBoard({ now = Date.now, storage = null }: {
  now?: () => number
  storage?: DemoStorage | null
}) {
  const fresh = () => ({ actorId: DEMO_PEOPLE.meera, data: createDemoBoard(now()) })
  const [demo, setDemo] = useState<DemoSnapshot>(
    () => (storage === null ? null : loadDemo(storage)) ?? fresh(),
  )
  const [notice, setNotice] = useState('')
  const [resetCount, setResetCount] = useState(0)

  function commit(next: DemoSnapshot) {
    setDemo(next)
    if (storage !== null) saveDemo(storage, next)
  }

  function send(command: BoardCommand, onApplied?: () => void) {
    const { actorId, data } = demo
    const newId = () => {
      if (command.type === 'add-task') return `task-${data.tasks.length + 1}`
      if (command.type === 'post-ask') return `req-${data.requests.length + 1}`
      return `conn-${data.connections.length + 1}`
    }
    const result = applyBoardCommand(data, actorId, DEMO_ROOM_ID, now(), newId, command)
    commit({ actorId, data: result.data })
    setNotice(result.message)
    if (result.outcome === 'applied') onApplied?.()
  }

  return (
    <App
      key={`${demo.actorId}-${resetCount}`}
      view={{ ...demo, roomId: DEMO_ROOM_ID, revision: 0 }}
      send={send}
      notice={notice}
      statusText={storage === null ? 'Storage unavailable in this test.' : 'Saved in test storage.'}
      now={now}
      controls={(
        <>
          <label htmlFor="demo-role">Demo role</label>
          <select id="demo-role" value={demo.actorId} onChange={(event) => {
            commit({ ...demo, actorId: event.target.value })
            setNotice('')
          }}>
            {demo.data.people.map((person) => (
              <option key={person.id} value={person.id}>{person.displayName}</option>
            ))}
          </select>
          <button type="button" onClick={() => {
            commit(fresh())
            setNotice('')
            setResetCount((count) => count + 1)
          }}>
            Reset demo
          </button>
        </>
      )}
    />
  )
}
