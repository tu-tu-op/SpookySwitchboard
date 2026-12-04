import { useAppApi } from '@kirocrew/app-sdk'
import { useEffect, useRef, useState } from 'react'
import App from './App.tsx'
import boardStyles from './App.css?inline'
import baseStyles from './index.css?inline'
import type { BoardCommand, BoardResponse, BoardView } from './domain/boardCommands.ts'

const BOARD_ENDPOINT = '/api/apps/haunted-switchboard/board'
const REFRESH_MS = 4_000

function needsSignIn(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'status' in error &&
    (error.status === 401 || error.status === 403)
}

function commandId(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) =>
    part.toString(16).padStart(8, '0'),
  ).join('')
}

function currentBoard(previous: BoardView | null, incoming: BoardView): BoardView {
  if (previous === null || previous.actorId !== incoming.actorId || previous.revision < incoming.revision) {
    return incoming
  }
  return previous
}

export default function HauntedSwitchboard() {
  const api = useAppApi()
  const [view, setView] = useState<BoardView | null>(null)
  const [notice, setNotice] = useState('')
  const [connection, setConnection] = useState<'loading' | 'ready' | 'offline' | 'signed-out'>('loading')
  const [saving, setSaving] = useState(false)
  const inFlight = useRef(false)
  const retry = useRef<{ id: string; serialized: string } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    let reading = false

    async function refresh() {
      if (reading || controller.signal.aborted) return
      reading = true
      try {
        const response = await api.get<BoardResponse>(BOARD_ENDPOINT, { signal: controller.signal })
        if (controller.signal.aborted) return
        setView((previous) => currentBoard(previous, response.view))
        setConnection('ready')
      } catch (error) {
        if (controller.signal.aborted) return
        if (needsSignIn(error)) {
          setView(null)
          setConnection('signed-out')
        } else {
          setConnection('offline')
        }
      } finally {
        reading = false
      }
    }

    void refresh()
    const timer = setInterval(refresh, REFRESH_MS)
    window.addEventListener('focus', refresh)
    return () => {
      controller.abort()
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [api])

  async function send(command: BoardCommand, onApplied?: () => void) {
    if (inFlight.current) return
    if ('dueAt' in command && !Number.isFinite(command.dueAt)) {
      setNotice('Choose a valid due time.')
      return
    }
    inFlight.current = true
    setSaving(true)
    const serialized = JSON.stringify(command)
    const id = retry.current?.serialized === serialized ? retry.current.id : commandId()
    retry.current = { id, serialized }
    try {
      const response = await api.post<BoardResponse>(BOARD_ENDPOINT, { id, command })
      retry.current = null
      setView((previous) => currentBoard(previous, response.view))
      setConnection('ready')
      setNotice(response.feedback?.message ?? '')
      if (response.feedback?.outcome === 'applied') onApplied?.()
    } catch (error) {
      if (needsSignIn(error)) {
        setView(null)
        setConnection('signed-out')
      } else {
        setConnection('offline')
        setNotice('Crew could not confirm the save. Try the same action again to retry it.')
      }
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  const statusText = saving ? 'Saving…' : connection === 'offline' ? 'Reconnecting to Crew…' : 'Shared in Crew'
  return (
    <div className="haunted-switchboard">
      <style>{`${baseStyles}\n@scope (.haunted-switchboard) {${boardStyles}}`}</style>
      {view === null ? (
        <main className="board-page">
          <h1>The Haunted Switchboard</h1>
          <p role="status">
            {connection === 'signed-out'
              ? 'Open this board from a signed-in Crew account.'
              : connection === 'offline'
                ? 'The board is unavailable. Check the Crew Gateway and Node.js on its PATH.'
                : 'Opening the Crew board…'}
          </p>
        </main>
      ) : (
        <App key={view.actorId} view={view} send={send} notice={notice} statusText={statusText} saving={saving} />
      )}
    </div>
  )
}
