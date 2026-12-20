import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query'
import { useAccount } from './session'
import { useEffect, useState } from 'react'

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
