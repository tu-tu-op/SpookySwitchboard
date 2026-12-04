import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import App from './data/DemoBoard.test-support.tsx'
import { DEMO_PEOPLE } from './data/fixture.ts'
import { DEMO_STORAGE_KEY, type DemoStorage } from './data/demoStorage.test-support.ts'

afterEach(cleanup)

const clock = () => Date.UTC(2026, 11, 4, 18, 0)

function memoryStorage(): DemoStorage & { items: Map<string, string> } {
  const items = new Map<string, string>()
  return {
    items,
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
const actAs = (personId: string) =>
  fireEvent.change(screen.getByLabelText('Demo role'), { target: { value: personId } })
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

/** Meera invites Ravi, Ravi accepts, Meera records the next step. */
function playFlow(nextStep: string) {
  click('Invite Ravi')
  expect(within(region('Needs a Hand')).getByText('Request: pending')).toBeTruthy()
  expect(within(region('Needs a Hand')).getByText('Connection: invited (Ravi)')).toBeTruthy()

  actAs(DEMO_PEOPLE.ravi)
  click('Accept')
  expect(within(region('Needs a Hand')).getByText('Request: connected')).toBeTruthy()
  expect(screen.getByRole('img', { name: 'Cable lit' })).toBeTruthy()

  actAs(DEMO_PEOPLE.meera)
  fireEvent.change(screen.getByLabelText('Next step'), { target: { value: nextStep } })
  click('Record next step')
}

describe('Meera-Ravi demo flow', () => {
  it('records the next step on the task, keeps it after a reload, and replays after reset', () => {
    const storage = memoryStorage()
    const first = render(<App now={clock} storage={storage} />)

    expect(within(region('Upcoming tasks')).getByText('Owner: Meera')).toBeTruthy()
    expect(within(region('Upcoming tasks')).getByText(/\(in 90 min\)$/)).toBeTruthy()
    expect(within(region('Needs a Hand')).getByText('Request: open')).toBeTruthy()
    expect(within(region('Available to Help')).queryByText('Tara')).toBeNull()
    expect(screen.getByRole('img', { name: 'Cable dark' })).toBeTruthy()

    playFlow('Open with the customer quote')
    expect(
      within(region('Upcoming tasks')).getByText('Next step: Open with the customer quote'),
    ).toBeTruthy()
    first.unmount()

    render(<App now={clock} storage={storage} />)
    expect(
      within(region('Upcoming tasks')).getByText('Next step: Open with the customer quote'),
    ).toBeTruthy()
    expect(JSON.parse(storage.items.get(DEMO_STORAGE_KEY) ?? '{}')).toMatchObject({ version: 2 })

    click('Reset demo')
    expect(within(region('Upcoming tasks')).queryByText(/Next step:/)).toBeNull()
    expect(within(region('Needs a Hand')).getByText('Request: open')).toBeTruthy()

    playFlow('Second run')
    expect(within(region('Upcoming tasks')).getByText('Next step: Second run')).toBeTruthy()
  })

  it('reopens the ask when Ravi declines', () => {
    render(<App now={clock} storage={memoryStorage()} />)
    click('Invite Ravi')
    actAs(DEMO_PEOPLE.ravi)
    click('Decline')

    expect(within(region('Needs a Hand')).getByText('Request: open')).toBeTruthy()
    expect(within(region('Needs a Hand')).getByText('Connection: declined (Ravi)')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Ravi declined. The request is open again.')
  })

  it('keeps the demo in memory and says so when storage is unavailable', () => {
    render(<App now={clock} storage={null} />)
    expect(screen.getByText(/Storage unavailable/)).toBeTruthy()

    playFlow('Open with the customer quote')
    expect(
      within(region('Upcoming tasks')).getByText('Next step: Open with the customer quote'),
    ).toBeTruthy()
  })
})
