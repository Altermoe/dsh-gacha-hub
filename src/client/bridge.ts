import { useCallback, useEffect, useRef } from 'react'
import { channel, errorCodes, GachaError, type HubCall, type HubEndpoints } from '../bridge.js'

export interface ClientRpc {
  call(
    channel: string,
    endpoint: string,
    payload: unknown,
    signal?: AbortSignal,
  ): Promise<{ ok: true; value: unknown } | { ok: false; error: { code: string } }>
}

export function connectHub(rpc: ClientRpc): HubCall {
  return async <K extends keyof HubEndpoints>(
    endpoint: K,
    payload: HubEndpoints[K]['input'],
    signal?: AbortSignal,
  ) => {
    const result = await rpc.call(channel, endpoint, payload, signal).catch(() => {
      throw new GachaError('unavailable')
    })
    signal?.throwIfAborted()
    if (result.ok) return result.value as HubEndpoints[K]['output']
    // Older Hosts reject capability endpoints introduced by newer Clients.
    if (
      (endpoint === 'login-methods' ||
        endpoint === 'refresh-accounts' ||
        endpoint === 'refresh-client' ||
        endpoint === 'refresh-progress' ||
        endpoint === 'account-avatars' ||
        endpoint === 'account-status' ||
        endpoint === 'delete-account' ||
        (endpoint === 'login' &&
          (payload as HubEndpoints['login']['input']).action === 'reauth')) &&
      result.error.code === 'invalid-request'
    ) {
      throw new GachaError('login-host-outdated')
    }
    throw new GachaError(errorCodes.find((code) => code === result.error.code) ?? 'unavailable')
  }
}

export function useRequest() {
  const controller = useRef<AbortController>(undefined)
  useEffect(() => () => controller.current?.abort(), [])
  return useCallback(() => {
    controller.current?.abort()
    controller.current = new AbortController()
    return controller.current.signal
  }, [])
}
