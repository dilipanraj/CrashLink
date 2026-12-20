// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MapPanel, FixDetails } from './MapPanel'
import { Share } from './Common'
import { gps, position, watchForeground } from './location'

const maps = vi.hoisted(() => ({
  options: vi.fn(),
  load: vi.fn(),
  mode: vi.fn(),
  center: vi.fn(),
}))
vi.mock('@googlemaps/js-api-loader', () => ({
  setOptions: maps.options,
  importLibrary: maps.load,
}))
vi.mock('react-leaflet', () => ({
  MapContainer: () => <div>Leaflet test map</div>,
  TileLayer: () => null,
  Circle: () => null,
  CircleMarker: () => null,
  Popup: () => null,
  useMap: vi.fn(),
  useMapEvents: vi.fn(),
}))
const coords = { latitude: 13.011, longitude: 80.219, accuracy: 12.5 }
const sample = (age = 0) =>
  ({ coords, timestamp: Date.now() - age }) as GeolocationPosition
const pins = [{ ...coords, label: 'Synthetic incident' }]
function geo(value: Partial<Geolocation>) {
  Object.defineProperty(navigator, 'geolocation', { value, configurable: true })
}
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.clearAllMocks()
})
it('uses Leaflet without a key and never loads Google', () => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '')
  render(<MapPanel pins={pins} />)
  screen.getByText('Leaflet test map')
  expect(maps.load).not.toHaveBeenCalled()
})
it('preserves incident coordinates and switches Google layers, then recovers from authorization failure', async () => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'mock')
  class Map {
    setMapTypeId = maps.mode
    setCenter = maps.center
    setZoom = vi.fn()
    addListener() {
      return { remove: vi.fn() }
    }
  }
  class Circle {
    setMap = vi.fn()
  }
  class AdvancedMarkerElement {
    append = vi.fn()
  }
  maps.load.mockResolvedValue({ Map, Circle, AdvancedMarkerElement })
  render(<MapPanel pins={pins} />)
  const select = await screen.findByLabelText('Map mode')
  await waitFor(() => expect(maps.mode).toHaveBeenCalledWith('roadmap'))
  expect(maps.center).toHaveBeenCalledWith({
    lat: coords.latitude,
    lng: coords.longitude,
  })
  for (const mode of ['satellite', 'hybrid', 'roadmap']) {
    fireEvent.change(select, { target: { value: mode } })
    expect(maps.mode).toHaveBeenLastCalledWith(mode)
  }
  act(() => {
    ;(window as unknown as { gm_authFailure: () => void }).gm_authFailure()
  })
  screen.getByText('Leaflet test map')
  screen.getByText(/Google Maps unavailable/)
})
it('reports position time and device uncertainty, without guessing missing accuracy', async () => {
  const p = sample()
  geo({ getCurrentPosition: (ok) => ok(p) })
  const fix = await gps()
  expect(fix.location_updated_at).toBe(new Date(p.timestamp).toISOString())
  const { rerender } = render(<FixDetails fix={fix} />)
  screen.getByText(/Device accuracy estimate ±12.5 m/)
  rerender(<FixDetails fix={{ ...fix, accuracy: undefined }} />)
  screen.getByText(/Accuracy unavailable/)
})
it.each([
  [1, 'Permission denied'],
  [2, 'Location unavailable'],
  [3, 'timed out'],
] as const)('distinguishes device error %i', async (code, text) => {
  geo({
    getCurrentPosition: (_, fail) =>
      fail?.({ code } as GeolocationPositionError),
  })
  await expect(gps()).rejects.toThrow(text)
})
it('expires a stalled permission request and permits retry', async () => {
  vi.useFakeTimers()
  geo({ getCurrentPosition: () => {} })
  const failed = expect(gps()).rejects.toThrow('timed out')
  await vi.advanceTimersByTimeAsync(10000)
  await failed
  geo({ getCurrentPosition: (ok) => ok(sample()) })
  await expect(gps()).resolves.toMatchObject(coords)
})
it('rejects stale, future and invalid positions', () => {
  expect(() => position(sample(61000))).toThrow('Stale')
  expect(() => position(sample(-1000))).toThrow()
  expect(() =>
    position({ ...sample(), coords: { ...sample().coords, latitude: 91 } }),
  ).toThrow()
})
it('stops watchers on explicit termination and unmount', async () => {
  const watchPosition = vi.fn(() => 0),
    clearWatch = vi.fn()
  geo({ watchPosition, clearWatch })
  const { unmount, rerender } = render(<Share send={vi.fn()} />)
  fireEvent.click(screen.getByText('Share foreground GPS'))
  rerender(<Share send={vi.fn()} />)
  await waitFor(() => expect(watchPosition).toHaveBeenCalledTimes(1))
  fireEvent.click(screen.getByText('Stop sharing'))
  expect(clearWatch).toHaveBeenCalledWith(0)
  fireEvent.click(screen.getByText('Share foreground GPS'))
  unmount()
  expect(clearWatch).toHaveBeenCalledTimes(2)
})
it('throttles fixes and blocks late callbacks while hidden and after logout', async () => {
  vi.useFakeTimers()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const clearWatch = vi.fn(),
    send = vi.fn().mockResolvedValue({})
  let accept: PositionCallback = () => {}
  geo({
    watchPosition: (ok) => {
      accept = ok
      return 2
    },
    clearWatch,
  })
  const stop = watchForeground(send, vi.fn(), vi.fn())
  const p = sample()
  accept(p)
  accept(p)
  await vi.advanceTimersByTimeAsync(1)
  expect(send).toHaveBeenCalledWith({
    ...coords,
    location_updated_at: new Date(p.timestamp).toISOString(),
  })
  accept(sample())
  hidden.mockReturnValue(true)
  document.dispatchEvent(new Event('visibilitychange'))
  expect(clearWatch).toHaveBeenCalledWith(2)
  accept(sample())
  await vi.advanceTimersByTimeAsync(9000)
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  stop()
  accept(sample())
  await vi.advanceTimersByTimeAsync(9000)
  expect(send).toHaveBeenCalledTimes(1)
})

it('preview requests a device fix on demand and never reports demo accuracy on denial', async () => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '')
  const { default: Preview } = await import('../Preview')
  window.history.replaceState(null, '', '/victim')
  localStorage.setItem(
    'crashlink_demo_user',
    JSON.stringify({ role: 'VICTIM', full_name: 'Demo' }),
  )
  try {
    const request = vi.fn<Geolocation['getCurrentPosition']>()
    request.mockImplementationOnce((_, fail) =>
      fail?.({ code: 1 } as GeolocationPositionError),
    )
    request.mockImplementationOnce((ok) => ok(sample()))
    geo({ getCurrentPosition: request })
    render(<Preview />)
    const locate = await screen.findByRole('button', { name: 'Locate Me' })
    expect(request).not.toHaveBeenCalled()
    fireEvent.click(locate)
    await screen.findByText(/Permission denied/)
    expect(screen.queryByText(/±500/)).toBeNull()
    expect(
      (screen.getByText(/SOS \/ I'm OK/).closest('button') as HTMLButtonElement)
        .disabled,
    ).toBe(true)
    fireEvent.click(locate)
    await screen.findByText(/Device accuracy estimate ±12.5 m/)
    expect(screen.getByText(/13.011000/)).toBeTruthy()
    expect(request).toHaveBeenCalledTimes(2)
  } finally {
    localStorage.removeItem('crashlink_demo_user')
    window.history.replaceState(null, '', '/')
  }
})
