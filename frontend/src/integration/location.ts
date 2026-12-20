import type { Location, Point } from '../services/api/types'
export type Fix = Point & { accuracy?: number; location_updated_at: string }
const options = { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 }
export function fresh(time: number) {
  const age = Date.now() - time
  return age >= 0 && age <= 60000
}
export function valid(p: Point) {
  return (
    Number.isFinite(p.latitude) &&
    Number.isFinite(p.longitude) &&
    Math.abs(p.latitude) <= 90 &&
    Math.abs(p.longitude) <= 180
  )
}
export function position({ coords, timestamp }: GeolocationPosition): Fix {
  if (!valid(coords)) throw Error('Invalid coordinates.')
  if (!fresh(timestamp)) throw Error('Stale or invalid position. Retry GPS.')
  const { latitude, longitude, accuracy } = coords
  return {
    latitude,
    longitude,
    accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : undefined,
    location_updated_at: new Date(timestamp).toISOString(),
  }
}
function explain(e?: GeolocationPositionError) {
  return e?.code === 1
    ? 'Permission denied. Allow location in browser settings.'
    : e?.code === 3
      ? 'Location timed out. Retry GPS.'
      : 'Location unavailable. Check device settings.'
}
export function gps(): Promise<Fix> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          Error(
            'GPS unavailable. Permission or location timed out. Retry GPS.',
          ),
        ),
      10000,
    )
    const fail = (e?: GeolocationPositionError) => {
      clearTimeout(timer)
      reject(Error('GPS unavailable. ' + explain(e)))
    }
    try {
      navigator.geolocation.getCurrentPosition(
        (p) => {
          clearTimeout(timer)
          try {
            resolve(position(p))
          } catch (e) {
            reject(e)
          }
        },
        fail,
        options,
      )
    } catch {
      fail()
    }
  })
}
export function watchForeground(
  send: (p: Location) => Promise<unknown>,
  report: (s: string) => void,
  stop: () => void,
) {
  let watcher: number | undefined,
    timer: number | undefined,
    latest: Fix | undefined
  let busy = false,
    generation = 0,
    lastSent = -Infinity
  function clear() {
    generation++
    if (watcher !== undefined) navigator.geolocation.clearWatch(watcher)
    watcher = undefined
    clearTimeout(timer)
    timer = undefined
    latest = undefined
  }
  function schedule() {
    if (!latest || busy || timer !== undefined || document.hidden) return
    timer = window.setTimeout(
      async () => {
        timer = undefined
        const fix = latest
        latest = undefined
        if (
          !fix ||
          document.hidden ||
          fix.accuracy == null ||
          !fresh(Date.parse(fix.location_updated_at))
        )
          return
        const current = generation
        busy = true
        lastSent = Date.now()
        try {
          await send({ ...fix, accuracy: fix.accuracy })
          if (current === generation)
            report(
              'Last shared ' +
                new Date(fix.location_updated_at).toLocaleTimeString() +
                ' · device estimate ±' +
                fix.accuracy +
                ' m',
            )
        } catch {
          if (current === generation)
            report('Location update failed. Waiting for another fix.')
        } finally {
          busy = false
          schedule()
        }
      },
      Math.max(0, 8000 - (Date.now() - lastSent)),
    )
  }
  function sync() {
    clear()
    if (document.hidden) {
      report('Paused while hidden')
      return
    }
    const current = generation
    report('Waiting for foreground GPS…')
    try {
      watcher = navigator.geolocation.watchPosition(
        (p) => {
          if (current !== generation || document.hidden) return
          latest = undefined
          try {
            const fix = position(p)
            if (fix.accuracy == null) {
              report('Accuracy unavailable. Fix not shared.')
              return
            }
            latest = fix
            schedule()
          } catch {
            report('Stale or invalid GPS. Waiting for another fix.')
          }
        },
        (e) => {
          if (current !== generation) return
          latest = undefined
          report(explain(e))
          if (e.code === 1) {
            clear()
            stop()
          }
        },
        options,
      )
    } catch {
      report('Tracking unavailable.')
      stop()
    }
  }
  document.addEventListener('visibilitychange', sync)
  sync()
  return () => {
    clear()
    document.removeEventListener('visibilitychange', sync)
  }
}
