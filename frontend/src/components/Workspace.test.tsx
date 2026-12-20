// @vitest-environment jsdom
import { fireEvent, screen, render, cleanup } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import { Workspace, ResponseTimeline } from './Workspace'

afterEach(() => {
  cleanup()
  localStorage.removeItem('cl.theme')
})
it('persists theme across portal visits without losing user context or sign out', () => {
  const leave = vi.fn()
  const page = (
    <Workspace
      title="Command centre"
      name="Demo User"
      role="ADMIN"
      logout={leave}
      preview
    >
      <p>Demo records</p>
    </Workspace>
  )
  const first = render(page)
  fireEvent.click(screen.getByRole('button', { name: 'Dark mode' }))
  expect(screen.getByText('Demo records').closest('.dark')).toBeTruthy()
  first.unmount()
  render(page)
  screen.getByRole('button', { name: 'Light mode' })
  screen.getByText('Administrator')
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
  expect(leave).toHaveBeenCalledTimes(1)
})
it('labels simulated notification steps without asserting delivery', () => {
  render(<ResponseTimeline steps={[{ time: 'T+5s', label: 'SMS sent' }]} />)
  expect(screen.queryByText('SMS sent')).toBeNull()
  screen.getByText(/no message sent/)
})
