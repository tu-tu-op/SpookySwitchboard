import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App, { CLOCK_TICK_MS } from './data/DemoBoard.test-support.tsx'
import { DEMO_PEOPLE, DEMO_TASK_ID } from './data/fixture.ts'
import { MINUTE_MS } from './domain/index.ts'
import type { DemoStorage } from './data/demoStorage.test-support.ts'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

// 23:30 IST on 4 Dec 2026. The demo room shows times in Asia/Kolkata.
const START = Date.UTC(2026, 11, 4, 18, 0)
const { meera, ravi, tara } = DEMO_PEOPLE
const DECK_ASK = 'Can someone check my pitch flow before the client demo?'
const DECK_EMPTY = 'Nobody can help with pitch-review right now. This ask stays open.'

function memoryStorage(): DemoStorage {
  const items = new Map<string, string>()
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value)
    },
    removeItem: (key) => {
      items.delete(key)
    },
  }
}

const region = (name: string) => screen.getByRole('region', { name })
const form = (name: string) => {
  const summary = screen.queryByText(name, { selector: 'summary' })
  if (summary !== null && !summary.closest('details')?.open) fireEvent.click(summary)
  return within(screen.getByRole('form', { name }))
}
const notice = () => screen.getByRole('status').textContent
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const actAs = (personId: string) =>
  fireEvent.change(screen.getByLabelText('Demo role'), { target: { value: personId } })

/** The card (list item) in a panel that shows this text. */
function card(panel: string, text: string) {
  const item = within(region(panel)).getByText(text).closest('li')
  if (item === null) throw new Error(`No card shows "${text}"`)
  return within(item)
}

function addTask(title: string, due: string) {
  const fields = form('Add a task')
  fireEvent.change(fields.getByLabelText('Title'), { target: { value: title } })
  fireEvent.change(fields.getByLabelText(/^Due/), { target: { value: due } })
  fireEvent.click(fields.getByRole('button', { name: 'Add task' }))
}

function postBlocker(ask: { task: string; skill: string; text: string; to?: string; minutes?: string }) {
  const fields = form('Ask for a hand')
  fireEvent.change(fields.getByLabelText('Task'), { target: { value: ask.task } })
  fireEvent.change(fields.getByLabelText('Skill'), { target: { value: ask.skill } })
  fireEvent.change(fields.getByLabelText('Short ask'), { target: { value: ask.text } })
  fireEvent.change(fields.getByLabelText('Time needed'), { target: { value: ask.minutes ?? '15' } })
  fireEvent.change(fields.getByLabelText('Who can see it'), { target: { value: ask.to ?? 'room' } })
  fireEvent.click(fields.getByRole('button', { name: 'Post blocker' }))
}

/** Meera invites Ravi, Ravi accepts, Meera records the next step. */
function connectAndResolve(ask: string, nextStep: string) {
  fireEvent.click(card('Needs a Hand', ask).getByRole('button', { name: 'Invite Ravi' }))
  actAs(ravi)
  fireEvent.click(card('Needs a Hand', ask).getByRole('button', { name: 'Accept' }))
  actAs(meera)
  const ghost = card('Needs a Hand', ask)
  fireEvent.change(ghost.getByLabelText('Next step'), { target: { value: nextStep } })
  fireEvent.click(ghost.getByRole('button', { name: 'Record next step' }))
}

describe('own task and blocker', () => {
  it('adds a task, posts a fresh blocker, matches and resolves it, and keeps it after a refresh', () => {
    const storage = memoryStorage()
    const first = render(<App now={() => START} storage={storage} />)

    addTask('Fix the login copy', '2026-12-05T01:30')
    const task = card('Upcoming tasks', 'Fix the login copy')
    expect(task.getByText('Owner: Meera')).toBeTruthy()
    expect(task.getByText(/\(in 120 min\)$/)).toBeTruthy()
    expect(task.getByText('Task: open')).toBeTruthy()

    postBlocker({ task: 'task-2', skill: 'pitch-review', text: 'Is the error text clear?', minutes: '10' })
    const ghost = card('Needs a Hand', 'Is the error text clear?')
    expect(ghost.getByText('Request: open')).toBeTruthy()
    expect(ghost.getByText('Time needed: about 10 min')).toBeTruthy()
    expect(ghost.getByText('Ravi has pitch-review and is available for 15 more min.')).toBeTruthy()

    connectAndResolve('Is the error text clear?', 'Say which field is wrong')
    expect(card('Upcoming tasks', 'Fix the login copy').getByText('Next step: Say which field is wrong')).toBeTruthy()
    expect(card('Upcoming tasks', 'Client demo deck').queryByText(/^Next step:/)).toBeNull()

    first.unmount()
    render(<App now={() => START} storage={storage} />)
    expect(card('Upcoming tasks', 'Fix the login copy').getByText('Next step: Say which field is wrong')).toBeTruthy()
  })

  it('lets only the owner edit a task', () => {
    render(<App now={() => START} storage={memoryStorage()} />)
    fireEvent.click(card('Upcoming tasks', 'Client demo deck').getByRole('button', { name: 'Edit task' }))
    const edit = form('Edit Client demo deck')
    fireEvent.change(edit.getByLabelText('Title'), { target: { value: 'Client demo deck, final' } })
    fireEvent.change(edit.getByLabelText('State'), { target: { value: 'done' } })
    fireEvent.click(edit.getByRole('button', { name: 'Save task' }))

    expect(card('Upcoming tasks', 'Client demo deck, final').getByText('Task: done')).toBeTruthy()
    actAs(ravi)
    expect(card('Upcoming tasks', 'Client demo deck, final').queryByRole('button', { name: 'Edit task' })).toBeNull()
  })

  it('keeps a direct ask and its next step away from the third person', () => {
    render(<App now={() => START} storage={memoryStorage()} />)
    postBlocker({ task: DEMO_TASK_ID, skill: 'pitch-review', text: 'Rate my opening line?', to: ravi })
    expect(card('Needs a Hand', 'Rate my opening line?').getByText('Audience: only Ravi')).toBeTruthy()

    actAs(tara)
    expect(screen.queryByText('Rate my opening line?')).toBeNull()
    actAs(meera)
    connectAndResolve('Rate my opening line?', 'Use the quiet intro')
    expect(card('Upcoming tasks', 'Client demo deck').getByText('Next step: Use the quiet intro')).toBeTruthy()

    actAs(ravi)
    expect(card('Upcoming tasks', 'Client demo deck').getByText('Next step: Use the quiet intro')).toBeTruthy()
    actAs(tara)
    expect(screen.queryByText('Next step: Use the quiet intro')).toBeNull()
    expect(screen.queryByText('Rate my opening line?')).toBeNull()
  })

  it('labels a two-way match without changing who can help', () => {
    render(<App now={() => START} storage={memoryStorage()} />)
    actAs(ravi)
    postBlocker({ task: DEMO_TASK_ID, skill: 'api-debugging', text: 'Why does the demo API time out?' })
    actAs(meera)

    const ghost = card('Needs a Hand', DECK_ASK)
    expect(ghost.getByText('Can help each other')).toBeTruthy()
    expect(ghost.getAllByRole('button', { name: /^Invite / })).toHaveLength(1)
  })
})

describe('empty and unavailable states', () => {
  it('keeps an unmatched ask visible with a clear empty state', () => {
    render(<App now={() => START} storage={memoryStorage()} />)
    actAs(ravi)
    click('Turn Focus on')
    expect(within(region('Available to Help')).queryByText('Ravi')).toBeNull()

    actAs(meera)
    const ghost = card('Needs a Hand', DECK_ASK)
    expect(ghost.getByText('Request: open')).toBeTruthy()
    expect(ghost.getByText(DECK_EMPTY)).toBeTruthy()

    click('Stop being available')
    expect(within(region('Available to Help')).getByText('Nobody is free right now.')).toBeTruthy()
  })

  it('rejects invalid input with a message and changes nothing', () => {
    render(<App now={() => START} storage={memoryStorage()} />)
    addTask('   ', '2026-12-05T01:30')
    expect(notice()).toBe('Write a task title of 1 to 80 characters.')
    addTask('Too late', '2026-12-04T22:00')
    expect(notice()).toBe('Pick a due time later than now.')
    addTask('No time', '')
    expect(notice()).toBe('Pick a valid due time.')
    expect(within(region('Upcoming tasks')).getAllByRole('listitem')).toHaveLength(1)

    postBlocker({ task: DEMO_TASK_ID, skill: 'pitch-review', text: '   ' })
    expect(notice()).toBe('Write a short ask of 1 to 140 characters.')
    expect(within(region('Needs a Hand')).getAllByText(/^Request:/)).toHaveLength(1)
  })

  it('lets a member edit skills and offer 15 minutes, then drops the offer as time passes', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    let clock = START
    render(<App now={() => clock} storage={memoryStorage()} />)

    actAs(tara)
    click('Available for 15 minutes')
    expect(screen.getByText(/^Focus: off\./)).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'copy-editing' }))
    expect(card('Available to Help', 'Tara').getByText('Offers: copy-editing, pitch-review')).toBeTruthy()

    actAs(meera)
    const invites = card('Needs a Hand', DECK_ASK).getAllByRole('button', { name: /^Invite / })
    expect(invites.map((button) => button.textContent)).toEqual(['Invite Ravi', 'Invite Tara'])

    clock = START + 16 * MINUTE_MS
    act(() => {
      vi.advanceTimersByTime(CLOCK_TICK_MS)
    })
    expect(within(region('Available to Help')).getByText('Nobody is free right now.')).toBeTruthy()
    expect(card('Needs a Hand', DECK_ASK).getByText(DECK_EMPTY)).toBeTruthy()
  })
})
