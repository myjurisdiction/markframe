export function exportConfig(env: NodeJS.ProcessEnv = process.env) {
  function setting(name: string, fallback: number, max: number, min = 1) {
    const key = 'MARKFRAME_EXPORT_' + name
    const value = Number(env[key] ?? fallback)
    if (!Number.isSafeInteger(value) || value < min || value > max) {
      throw new Error(`${key} must be an integer between ${min} and ${max}.`)
    }
    return value
  }
  return {
    concurrency: setting('CONCURRENCY', 2, 8),
    capacity: setting('CAPACITY', 32, 500),
    timeoutMs: setting('TIMEOUT_MS', 60000, 600000),
    retries: setting('RETRIES', 1, 3, 0),
    retentionDays: setting('RETENTION_DAYS', 7, 365),
  }
}
export type ExportConfig = ReturnType<typeof exportConfig>
