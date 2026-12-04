import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import App from './App.tsx'
import { createDemoBoard, DEMO_PEOPLE, DEMO_ROOM_ID } from './data/fixture.ts'

afterEach(cleanup)

const view = {
  actorId: DEMO_PEOPLE.meera,
  roomId: DEMO_ROOM_ID,
  revision: 0,
  data: createDemoBoard(Date.now()),
}
const send = () => {}

describe('board shell', () => {
  it('shows one board with the three columns in order', () => {
    render(<App view={view} send={send} />)

    const columnTitles = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent)
    expect(columnTitles).toEqual(['Upcoming tasks', 'Needs a Hand', 'Available to Help'])
    expect(screen.getAllByRole('region')).toHaveLength(3)
  })

  it('shows the signed-in member without offering a role switch', () => {
    render(<App view={view} send={send} />)
    expect(screen.getByText('Meera', { selector: 'strong' })).toBeTruthy()
    expect(screen.queryByLabelText('Demo role')).toBeNull()
  })
})
