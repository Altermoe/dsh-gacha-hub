import { startRequest } from './diagnostics.js'

type RequestSpan = NonNullable<ReturnType<typeof startRequest>>

export function abortOutcome(signal?: AbortSignal | null) {
  if (!signal?.aborted) return undefined
  if (signal.reason instanceof DOMException && signal.reason.name === 'TimeoutError') {
    return { outcome: 'error', errorCode: 'timeout' } as const
  }
  return { outcome: 'cancelled' } as const
}

function privateEndpoint(url?: URL | null) {
  switch (url?.hostname) {
    case 'passport-api.mihoyo.com':
      return 'mihoyo.sms'
    case 'api-takumi.mihoyo.com':
      return 'mihoyo.wish-authorization'
    case 'public-operation-hk4e.mihoyo.com':
    case 'public-operation-hk4e-sg.hoyoverse.com':
      return 'mihoyo.genshin-history'
    case 'public-operation-hkrpg.mihoyo.com':
    case 'public-operation-hkrpg-sg.hoyoverse.com':
      return 'mihoyo.star-rail-history'
    default:
      return 'mihoyo.private'
  }
}

async function observeResponse(
  send: () => Promise<Response>,
  span: RequestSpan,
  signal?: AbortSignal | null,
) {
  function finishError(defaultCode: string, httpStatus?: number) {
    const aborted = abortOutcome(signal)
    const details = httpStatus === undefined ? {} : { httpStatus }
    if (aborted?.outcome === 'cancelled') span.finish('cancelled', details)
    else span.finish('error', { ...details, errorCode: aborted?.errorCode ?? defaultCode })
  }

  const response = await send().catch((error: unknown) => {
    finishError('transport')
    throw error
  })
  const httpStatus = response.status
  if (!response.ok) {
    span.finish('error', { httpStatus, errorCode: 'http' })
    return response
  }

  // The private adapters read the JSON once. Observe that read without teeing the response body.
  if (!Object.isExtensible(response) || Object.hasOwn(response, 'json')) {
    span.finish('success', { httpStatus })
    return response
  }
  const readJson = response.json.bind(response)
  Object.defineProperty(response, 'json', {
    configurable: true,
    writable: true,
    async value() {
      const payload: unknown = await readJson().catch((error: unknown) => {
        finishError('invalid-response', httpStatus)
        throw error
      })
      const code = payload && typeof payload === 'object' && 'retcode' in payload && payload.retcode
      if (typeof code !== 'number' || !Number.isSafeInteger(code)) {
        span.finish('error', { httpStatus, errorCode: 'invalid-response' })
      } else if (code === 0) {
        span.finish('success', { httpStatus, retcode: code })
      } else {
        span.finish('error', { httpStatus, retcode: code, errorCode: 'retcode' })
      }
      return payload
    },
  })
  return response
}

export function observePrivateFetch(fetchRequest: typeof fetch): typeof fetch {
  return (input, init) => {
    const request = input instanceof Request ? input : undefined
    const url = input instanceof URL ? input : URL.parse(request?.url ?? String(input))
    const method = (init?.method ?? request?.method ?? 'GET').toUpperCase()
    const span = startRequest(
      privateEndpoint(url),
      method === 'GET' || method === 'POST' ? method : 'OTHER',
    )
    if (!span) return fetchRequest(input, init)
    const signal = init?.signal === undefined ? request?.signal : init.signal
    return observeResponse(async () => fetchRequest(input, init), span, signal)
  }
}
