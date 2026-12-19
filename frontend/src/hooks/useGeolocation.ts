import { useCallback, useEffect, useState } from 'react'

export interface GeolocationState {
  latitude: number
  longitude: number
  accuracy: number
  error: string | null
  loading: boolean
  lastUpdated: string | null
  isFallback: boolean
  retry: () => void
}

const CHENNAI_FALLBACK = {
  latitude: 13.0418,
  longitude: 80.2341,
}

export function useGeolocation(): GeolocationState {
  const [latitude, setLatitude] = useState<number>(CHENNAI_FALLBACK.latitude)
  const [longitude, setLongitude] = useState<number>(CHENNAI_FALLBACK.longitude)
  const [accuracy, setAccuracy] = useState<number>(100)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)
  const [isFallback, setIsFallback] = useState<boolean>(false)
  const [retryTick, setRetryTick] = useState<number>(0)

  const retry = useCallback(() => {
    setError(null)
    setLoading(true)
    setIsFallback(false)
    setRetryTick((prev) => prev + 1)
  }, [])

  useEffect(() => {
    if (!('geolocation' in navigator)) {
      const fallbackTimer = window.setTimeout(() => {
        setLatitude(CHENNAI_FALLBACK.latitude)
        setLongitude(CHENNAI_FALLBACK.longitude)
        setAccuracy(500)
        setIsFallback(true)
        setError(
          'Geolocation is not supported by this browser. Using Chennai demo coordinates.'
        )
        setLoading(false)
        setLastUpdated(new Date().toISOString())
      }, 0)
      return () => window.clearTimeout(fallbackTimer)
    }

    let watchId: number | null = null

    watchId = navigator.geolocation.watchPosition(
      (position) => {
        setLatitude(position.coords.latitude)
        setLongitude(position.coords.longitude)
        setAccuracy(Math.max(position.coords.accuracy || 20, 10))
        setError(null)
        setLoading(false)
        setIsFallback(false)
        setLastUpdated(new Date().toISOString())
      },
      (geoError) => {
        let message = 'Unable to retrieve your location.'
        if (geoError.code === geoError.PERMISSION_DENIED) {
          message = 'Location permission denied. Using Chennai demo fallback.'
        } else if (geoError.code === geoError.POSITION_UNAVAILABLE) {
          message = 'Location unavailable. Using Chennai demo fallback.'
        } else if (geoError.code === geoError.TIMEOUT) {
          message = 'Location request timed out. Using Chennai demo fallback.'
        }

        setLatitude(CHENNAI_FALLBACK.latitude)
        setLongitude(CHENNAI_FALLBACK.longitude)
        setAccuracy(500)
        setIsFallback(true)
        setError(message)
        setLoading(false)
        setLastUpdated(new Date().toISOString())
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    )

    return () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId)
      }
    }
  }, [retryTick])

  return {
    latitude,
    longitude,
    accuracy,
    error,
    loading,
    lastUpdated,
    isFallback,
    retry,
  }
}