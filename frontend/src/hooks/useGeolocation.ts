import { useEffect, useState } from 'react'
import { gps, type Fix } from '../integration/location'

export function useGeolocation() {
  const [fix, setFix] = useState<Fix>()
  const [status, note] = useState('')
  const stale = useStale(fix?.location_updated_at)
  async function locate() {
    note('Locating…')
    setFix(undefined)
    try {
      setFix(await gps())
      note('')
    } catch (error) {
      note((error as Error).message)
    }
  }
  return { fix: stale ? undefined : fix, stale, status, locate }
}

export function useStale(stamp?: string) {
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    if (!stamp) return
    const timer = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [stamp])
  return (
    !!stamp &&
    (!Number.isFinite(Date.parse(stamp)) || now - Date.parse(stamp) > 60000)
  )
}
