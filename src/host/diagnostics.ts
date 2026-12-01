import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { GachaError, errorCodes } from '../bridge.js'
import type {
  DiagnosticEntry,
  DiagnosticLogSnapshot,
  DiagnosticOperation,
  DiagnosticOperationContext,
  DiagnosticOutcome,
  DiagnosticRequest,
} from '../diagnostics.js'

const operationLimit = 100
const requestLimit = 400

type Finished = Exclude<DiagnosticOutcome, 'pending'>
type RequestDetails = Pick<DiagnosticRequest, 'errorCode' | 'httpStatus' | 'retcode'>
type StartRequest = (
  endpoint: string,
  method: string,
) => {
  finish(outcome: Finished, details?: RequestDetails): void
}

const operationScope = new AsyncLocalStorage<StartRequest>()

export function startRequest(endpoint: string, method: string) {
  return operationScope.getStore()?.(endpoint, method)
}

interface LogRecord<Entry extends DiagnosticEntry> {
  entry: Entry
  order: number
}

export function createDiagnosticLog() {
  const operations: LogRecord<DiagnosticOperation>[] = []
  const requests: LogRecord<DiagnosticRequest>[] = []
  let order = 0

  function append<Entry extends DiagnosticEntry>(
    records: LogRecord<Entry>[],
    limit: number,
    entry: Entry,
  ) {
    const started = performance.now()
    const record = { order: order++, entry }
    records.push(record)
    if (records.length > limit) records.shift()
    return {
      update(changes: Partial<Entry>) {
        record.entry = { ...record.entry, ...changes }
      },
      finish(outcome: Finished, details?: Partial<Entry>) {
        if (record.entry.outcome !== 'pending') return
        record.entry = {
          ...record.entry,
          ...details,
          outcome,
          durationMs: Math.round(performance.now() - started),
        }
      },
    }
  }

  return {
    async runOperation<T>(
      operation: string,
      run: (setContext: (context: DiagnosticOperationContext) => void) => Promise<T>,
      signal?: AbortSignal,
    ): Promise<T> {
      const operationId = randomUUID()
      const span = append(operations, operationLimit, {
        kind: 'operation',
        id: operationId,
        operationId,
        operation,
        startedAt: new Date().toISOString(),
        outcome: 'pending',
      })
      return operationScope.run(
        (endpoint, method) =>
          append(requests, requestLimit, {
            kind: 'request',
            id: randomUUID(),
            operationId,
            endpoint,
            method,
            startedAt: new Date().toISOString(),
            outcome: 'pending',
          }),
        async () => {
          try {
            const value = await run((context) => span.update({ context }))
            span.finish('success')
            return value
          } catch (error) {
            if (
              signal?.aborted ||
              (error instanceof GachaError && error.code === 'refresh-cancelled')
            ) {
              span.finish('cancelled')
            } else {
              const errorCode =
                error instanceof GachaError && errorCodes.includes(error.code)
                  ? error.code
                  : 'storage'
              span.finish('error', { errorCode })
            }
            throw error
          }
        },
      )
    },
    snapshot(): DiagnosticLogSnapshot {
      return {
        version: 1,
        limit: operationLimit + requestLimit,
        entries: [...operations, ...requests]
          .sort((left, right) => right.order - left.order)
          .map(({ entry }) => entry),
      }
    },
  }
}
