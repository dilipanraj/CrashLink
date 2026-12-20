import { setOptions, importLibrary } from '@googlemaps/js-api-loader'
async function load(key: string) {
  setOptions({ key, v: 'weekly' })
  const [maps, markers] = await Promise.all([
    importLibrary('maps'),
    importLibrary('marker'),
  ])
  return {
    Map: maps.Map,
    Circle: maps.Circle,
    Marker: markers.AdvancedMarkerElement,
  }
}
export type Maps = Awaited<ReturnType<typeof load>>
let pending: Promise<Maps> | undefined
const failures = new Set<() => void>()
let failed = false
export function connectMaps(
  key: string,
  ready: (maps: Maps) => void,
  fallback: () => void,
) {
  if (!key.trim() || failed) {
    fallback()
    return
  }
  let alive = true
  const fail = () => {
    if (alive) {
      alive = false
      fallback()
    }
  }
  failures.add(fail)
  if (!pending) {
    Object.assign(window, {
      gm_authFailure: () => {
        failed = true
        failures.forEach((fn) => fn())
      },
    })
    pending = load(key)
  }
  const timer = setTimeout(fail, 10000)
  pending.then((maps) => {
    clearTimeout(timer)
    if (alive) ready(maps)
  }, fail)
  return () => {
    alive = false
    clearTimeout(timer)
    failures.delete(fail)
  }
}
