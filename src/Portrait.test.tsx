import { render } from '@testing-library/react'
import { expect, test } from 'vitest'
import Portrait from './Portrait.tsx'

test('assigns the three drawn portrait variants to Crew members', () => {
  const crewIds = [1, 2, 3].map((index) => `p_${String(index).padStart(32, '0')}`)
  const html = crewIds.map((id) => {
    const { container, unmount } = render(<Portrait personId={id} name="X Y" />)
    expect(container.querySelector('svg')).not.toBeNull()
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull()
    const markup = container.innerHTML
    unmount()
    return markup
  })
  expect(new Set(html).size).toBe(3)
})

test('an unknown person falls back to initials', () => {
  const { container } = render(<Portrait personId="person-nobody" name="Una Known" />)
  expect(container.querySelector('svg')).toBeNull()
  expect(container.textContent).toBe('UK')
})
