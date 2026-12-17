import { http } from '@/lib/http'

const modelingRequest = { handleForbiddenLocally: true } as const

/** The warehouse-layer slice replaces the skeleton item type; the endpoint returns an empty list today. */
export function listDataLayers(signal?: AbortSignal) {
  return http.get<unknown[]>('/wdata/modeling/data-layers', { ...modelingRequest, signal })
}
