import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query'
import { useAccount } from './session'
export { useStale } from '../hooks/useGeolocation'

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
