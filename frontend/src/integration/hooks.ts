import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query'
import { useAccount } from './session'
import type { Location } from '../services/api/types'

export function useRead<T>(
  key: unknown[],
  queryFn: () => Promise<T>,
  enabled = true,
) {
  const result = useQuery({ queryKey: key, queryFn, enabled })
  return { ...result, data: result.isError ? undefined : result.data }
}
export function useAction() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: (job: () => Promise<unknown>) => job(),
    onSuccess: () => {
      void cache.invalidateQueries()
    },
  })
}
export function useHistory(offset: number) {
  const { api } = useAccount()
  return useRead(['incidents', offset], () => api.incidents(offset))
}
export function gps(): Promise<Location> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(Error('GPS unavailable'))
    navigator.geolocation.getCurrentPosition(
      ({ coords: { latitude, longitude, accuracy }, timestamp }) => {
        if (
          !Number.isFinite(latitude + longitude + accuracy) ||
          Math.abs(latitude) > 90 ||
          Math.abs(longitude) > 180 ||
          accuracy < 0 ||
          Date.now() - timestamp > 60000
        )
          return reject(Error('Invalid fix'))
        resolve({
          latitude,
          longitude,
          accuracy,
          location_updated_at: new Date(timestamp).toISOString(),
        })
      },
      () => reject(Error('GPS permission denied or unavailable')),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 },
    )
  })
}
