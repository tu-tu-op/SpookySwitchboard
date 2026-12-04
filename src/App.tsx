import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import Portrait from './Portrait.tsx'
import ghostImage from './assets/switchboard-ghost.png'
import type { BoardCommand, BoardView } from './domain/boardCommands.ts'
import {
  ASK_MAX,
  canViewRequest,
  displayNameOf,
  findMember,
  formatInZone,
  fromZonedInputValue,
  HELP_DURATIONS,
  isAvailable,
  matchHelpers,
  MINUTE_MS,
  minutesLeft,
  NEXT_STEP_MAX,
  SKILL_KEYS,
  TITLE_MAX,
  toZonedInputValue,
  visibleNextSteps,
  type AvailableMember,
  type HelpRequest,
  type PersonId,
  type Task,
  type TaskStatus,
} from './domain/index.ts'

export interface AppProps {
  view: BoardView
  send: (command: BoardCommand, onApplied?: () => void) => void
  notice?: string
  statusText?: string
  saving?: boolean
  controls?: ReactNode
  now?: () => number
}

/** How often the board re-reads the clock, so expired offers leave discovery. */
export const CLOCK_TICK_MS = 30_000

function timeLeft(dueAt: number, now: number): string {
  const minutes = Math.ceil((dueAt - now) / MINUTE_MS)
  return minutes > 0 ? `in ${minutes} min` : 'overdue'
}

/** A form field's text value. */
function field(form: HTMLFormElement, name: string): string {
  const value = new FormData(form).get(name)
  return typeof value === 'string' ? value : ''
}

function App({ view, send, notice, statusText, saving = false, controls, now = Date.now }: AppProps) {
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null)
  const [, setTick] = useState(0)

  // Re-render on a timer, so discovery drops offers whose window has ended.
  useEffect(() => {
    const timer = setInterval(() => setTick((tick) => tick + 1), CLOCK_TICK_MS)
    return () => clearInterval(timer)
  }, [])

  const { actorId, roomId, data } = view
  const at = now()
  const name = (personId: PersonId) => displayNameOf(data, personId)
  const zone = data.rooms.find((room) => room.id === roomId)?.timeZone ?? 'UTC'
  const me = findMember(data, roomId, actorId)
  const meAvailable = me !== undefined && isAvailable(me, at)
  const others = data.members
    .filter((member) => member.roomId === roomId && member.personId !== actorId)
    .map((member) => member.personId)

  const tasks = data.tasks
    .filter((task) => task.roomId === roomId)
    .toSorted(
      (a, b) => Number(a.status === 'done') - Number(b.status === 'done') || a.dueAt - b.dueAt,
    )
  const openTasks = tasks.filter((task) => task.status === 'open')
  const asks = data.requests.filter(
    (request) =>
      (request.status === 'open' || request.status === 'pending' || request.status === 'connected') &&
      canViewRequest(data, actorId, request),
  )
  const helpers = data.members.filter(
    (member): member is AvailableMember =>
      member.roomId === roomId && isAvailable(member, at),
  )

  function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    send({
      type: 'add-task',
      title: field(form, 'title'),
      dueAt: fromZonedInputValue(field(form, 'due'), zone),
    }, () => form.reset())
  }

  function saveTask(event: FormEvent<HTMLFormElement>, task: Task) {
    event.preventDefault()
    const form = event.currentTarget
    send({
      type: 'edit-task',
      taskId: task.id,
      title: field(form, 'title'),
      dueAt: fromZonedInputValue(field(form, 'due'), zone),
      status: field(form, 'status') as TaskStatus,
    }, () => setEditingTaskId(null))
  }

  function postAsk(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const audience = field(form, 'audience')
    send({
      type: 'post-ask',
      taskId: field(form, 'task'),
      skill: field(form, 'skill'),
      ask: field(form, 'ask'),
      durationMinutes: Number(field(form, 'duration')),
      recipientId: audience === 'room' ? null : audience,
    }, () => form.reset())
  }

  function record(event: FormEvent<HTMLFormElement>, request: HelpRequest) {
    event.preventDefault()
    const form = event.currentTarget
    send({ type: 'record', requestId: request.id, nextStep: field(form, 'nextStep') }, () => form.reset())
  }

  function toggleSkill(skill: string, on: boolean) {
    const current: readonly string[] = me?.skills ?? []
    const skills = on ? [...current, skill] : current.filter((tag) => tag !== skill)
    send({ type: 'skills', skills })
  }

  return (
    <main className="board-page">
      <header className="board-header">
        <div className="board-hero">
          <div className="hero-copy">
            <h1>The Haunted <span>Switchboard</span></h1>
            <p className="hero-description">Find someone who can help with what’s blocking your task.</p>
          </div>
          <div className="hero-scene" aria-hidden="true">
            <div className="hero-mist" />
            <img className="flying-ghost" src={ghostImage} alt="" width="512" height="512" />
          </div>
        </div>
        <div className="board-controls">
          <Portrait personId={actorId} name={name(actorId)} />
          {controls ?? <strong>{name(actorId)}</strong>}
          <label className="motion-toggle">
            <input type="checkbox" />
            Pause motion
          </label>
          {statusText && <p className="storage-status">{statusText}</p>}
        </div>
        <p className="notice" role="status">
          {notice}
        </p>
      </header>

      <fieldset className="board" aria-label="Switchboard" disabled={saving}>
        <section className="board-column" aria-labelledby="upcoming-tasks-title">
          <h2 id="upcoming-tasks-title">Upcoming tasks</h2>
          {tasks.length === 0 && <p className="placeholder">No tasks yet.</p>}
          <ul className="cards">
            {tasks.map((task) => (
              <li key={task.id} className="card">
                <h3>{task.title}</h3>
                <p className="card-meta person-line">
                  <Portrait personId={task.ownerId} name={name(task.ownerId)} />
                  Owner: {name(task.ownerId)}
                </p>
                <p className="card-meta">
                  Due {formatInZone(task.dueAt, zone)} ({timeLeft(task.dueAt, at)})
                </p>
                <p className="state">Task: {task.status}</p>
                {visibleNextSteps(data, actorId, task.id).map((step) => (
                  <p key={step.requestId} className="next-step">
                    Next step: {step.nextStep}
                  </p>
                ))}
                {task.ownerId === actorId &&
                  (editingTaskId === task.id ? (
                    <form
                      className="stack-form"
                      aria-label={`Edit ${task.title}`}
                      onSubmit={(event) => saveTask(event, task)}
                    >
                      <label htmlFor={`${task.id}-title`}>Title</label>
                      <input
                        id={`${task.id}-title`}
                        name="title"
                        defaultValue={task.title}
                        maxLength={TITLE_MAX}
                      />
                      <label htmlFor={`${task.id}-due`}>Due ({zone})</label>
                      <input
                        id={`${task.id}-due`}
                        name="due"
                        type="datetime-local"
                        defaultValue={toZonedInputValue(task.dueAt, zone)}
                      />
                      <label htmlFor={`${task.id}-status`}>State</label>
                      <select id={`${task.id}-status`} name="status" defaultValue={task.status}>
                        <option value="open">open</option>
                        <option value="done">done</option>
                      </select>
                      <div className="actions">
                        <button type="submit">Save task</button>
                        <button type="button" onClick={() => setEditingTaskId(null)}>
                          Cancel edit
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button type="button" onClick={() => setEditingTaskId(task.id)}>
                      Edit task
                    </button>
                  ))}
              </li>
            ))}
          </ul>

          <details className="board-form">
            <summary>Add a task</summary>
            <form className="stack-form" aria-label="Add a task" onSubmit={addTask}>
              <p className="card-meta">New task owner: {name(actorId)}</p>
              <label htmlFor="new-task-title">Title</label>
              <input id="new-task-title" name="title" maxLength={TITLE_MAX} />
              <label htmlFor="new-task-due">Due ({zone})</label>
              <input
                id="new-task-due"
                name="due"
                type="datetime-local"
                defaultValue={toZonedInputValue(at + 60 * MINUTE_MS, zone)}
              />
              <button type="submit">Add task</button>
            </form>
          </details>
        </section>

        <section className="board-column board-requests" aria-labelledby="needs-a-hand-title">
          <h2 id="needs-a-hand-title">Needs a Hand</h2>
          {asks.length === 0 && <p className="placeholder">No ghosts need a hand right now.</p>}
          <ul className="cards">
            {asks.map((request) => {
              const connection = data.connections
                .filter((candidate) => candidate.requestId === request.id)
                .at(-1)
              const lit = connection?.status === 'accepted'
              const isAuthor = actorId === request.authorId
              const task = data.tasks.find((candidate) => candidate.id === request.taskId)
              const matches =
                isAuthor && request.status === 'open'
                  ? matchHelpers(data, { requestId: request.id, viewerId: actorId, now: at })
                  : []

              return (
                <li key={request.id} className={`card ghost-card ghost-${request.status}`}>
                  <h3 className="person-line">
                    <Portrait personId={request.authorId} name={name(request.authorId)} />
                    {name(request.authorId)} needs {request.skill}
                  </h3>
                  {request.status === 'open' && (
                    <img className="request-ghost" src={ghostImage} alt="" width="56" height="56" />
                  )}
                  <p className="card-meta">Task: {task?.title ?? 'Unknown task'}</p>
                  <p className="ask">{request.ask}</p>
                  <div className="request-details">
                    <p className="card-meta">
                      Audience:{' '}
                      {request.visibility.kind === 'room'
                        ? 'whole room'
                        : `only ${name(request.visibility.recipientId)}`}
                    </p>
                    <p className="card-meta">Time needed: about {request.durationMinutes} min</p>
                  </div>
                  <div className="request-states">
                    <p className="request-status">Request: {request.status}</p>
                    <p className="state">
                      Connection:{' '}
                      {connection === undefined
                        ? 'none'
                        : `${connection.status} (${name(connection.helperId)})`}
                    </p>
                  </div>
                  <div
                    className={lit ? 'cable cable-lit' : 'cable'}
                    role="img"
                    aria-label={lit ? 'Cable lit' : 'Cable dark'}
                  />

                  {isAuthor &&
                    request.status === 'open' &&
                    (matches.length === 0 ? (
                      <p className="placeholder">
                        Nobody can help with {request.skill} right now. This ask stays open.
                      </p>
                    ) : (
                      <ul className="matches">
                        {matches.map((match) => (
                          <li key={match.personId}>
                            <p>{match.reason}</p>
                            {match.reciprocal !== null && (
                              <p className="two-way">Can help each other</p>
                            )}
                            <button
                              type="button"
                              className="primary-action"
                              onClick={() => send({ type: 'invite', requestId: request.id, helperId: match.personId })}
                            >
                              Invite {match.displayName}
                            </button>
                          </li>
                        ))}
                      </ul>
                    ))}

                  {connection?.status === 'invited' && actorId === connection.helperId && (
                    <div className="actions">
                      <button
                        type="button"
                        className="primary-action"
                        onClick={() => send({ type: 'accept', connectionId: connection.id })}
                      >
                        Accept
                      </button>
                      <button type="button" onClick={() => send({ type: 'decline', connectionId: connection.id })}>
                        Decline
                      </button>
                    </div>
                  )}

                  {isAuthor && request.status === 'pending' && connection !== undefined && (
                    <div className="actions">
                      <p className="placeholder">Waiting for {name(connection.helperId)}.</p>
                      <button type="button" onClick={() => send({ type: 'cancel', connectionId: connection.id })}>
                        Cancel invitation
                      </button>
                    </div>
                  )}

                  {connection?.status === 'accepted' && (isAuthor || actorId === connection.helperId) && (
                    <button type="button" onClick={() => send({ type: 'cancel', connectionId: connection.id })}>
                      End connection
                    </button>
                  )}

                  {isAuthor && (
                    <button type="button" onClick={() => send({ type: 'withdraw', requestId: request.id })}>
                      Withdraw ask
                    </button>
                  )}

                  {isAuthor && request.status === 'connected' && (
                    <form className="next-step-form" onSubmit={(event) => record(event, request)}>
                      <label htmlFor={`next-step-${request.id}`}>Next step</label>
                      <input
                        id={`next-step-${request.id}`}
                        name="nextStep"
                        maxLength={NEXT_STEP_MAX}
                      />
                      <button type="submit" className="primary-action">
                        Record next step
                      </button>
                    </form>
                  )}
                </li>
              )
            })}
          </ul>

          {openTasks.length === 0 ? (
            <p className="placeholder">Add an open task to ask for a hand.</p>
          ) : (
            <details className="board-form">
              <summary>Ask for a hand</summary>
              <form className="stack-form" aria-label="Ask for a hand" onSubmit={postAsk}>
                <label htmlFor="ask-task">Task</label>
                <select id="ask-task" name="task">
                  {openTasks.map((task) => (
                    <option key={task.id} value={task.id}>
                      {task.title}
                    </option>
                  ))}
                </select>
                <label htmlFor="ask-skill">Skill</label>
                <select id="ask-skill" name="skill">
                  {SKILL_KEYS.map((skill) => (
                    <option key={skill} value={skill}>
                      {skill}
                    </option>
                  ))}
                </select>
                <label htmlFor="ask-text">Short ask</label>
                <input id="ask-text" name="ask" maxLength={ASK_MAX} />
                <label htmlFor="ask-duration">Time needed</label>
                <select id="ask-duration" name="duration" defaultValue="15">
                  {HELP_DURATIONS.map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {minutes} min
                    </option>
                  ))}
                </select>
                <label htmlFor="ask-audience">Who can see it</label>
                <select id="ask-audience" name="audience" defaultValue="room">
                  <option value="room">Whole room</option>
                  {others.map((personId) => (
                    <option key={personId} value={personId}>
                      Only {name(personId)}
                    </option>
                  ))}
                </select>
                <button type="submit">Post blocker</button>
              </form>
            </details>
          )}
        </section>

        <section className="board-column board-helpers" aria-labelledby="available-to-help-title">
          <h2 id="available-to-help-title">Available to Help</h2>
          {helpers.length === 0 && <p className="placeholder">Nobody is free right now.</p>}
          <ul className="cards">
            {helpers.map((member) => (
              <li key={member.personId} className="card">
                <h3 className="person-line">
                  <Portrait personId={member.personId} name={name(member.personId)} />
                  {name(member.personId)}
                </h3>
                <p className="card-meta">Offers: {member.skills.join(', ')}</p>
                <p className="card-meta">Free for {minutesLeft(member, at)} more min</p>
              </li>
            ))}
          </ul>
          {me !== undefined && (
            <fieldset className="my-settings">
              <legend>My settings: {name(actorId)}</legend>
              <div className="skill-picks">
                <span>Skills I offer</span>
                {SKILL_KEYS.map((skill) => (
                  <label key={skill}>
                    <input
                      type="checkbox"
                      checked={me.skills.includes(skill)}
                      onChange={(event) => toggleSkill(skill, event.target.checked)}
                    />
                    {skill}
                  </label>
                ))}
              </div>
              <p className="state">
                Focus: {me.focus ? 'on' : 'off'}.{' '}
                {meAvailable && me.availableUntil !== null
                  ? `Available until ${formatInZone(me.availableUntil, zone)}.`
                  : 'Not available.'}
              </p>
              <div className="actions">
                <button type="button" onClick={() => send({ type: 'availability', on: !meAvailable })}>
                  {meAvailable ? 'Stop being available' : 'Available for 15 minutes'}
                </button>
                <button type="button" onClick={() => send({ type: 'focus', on: !me.focus })}>
                  {me.focus ? 'Turn Focus off' : 'Turn Focus on'}
                </button>
              </div>
            </fieldset>
          )}
        </section>
      </fieldset>
    </main>
  )
}

export default App
