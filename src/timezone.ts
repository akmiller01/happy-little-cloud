// Pure helpers for working with ZIP-local wall-clock times.

// Parse an ISO local-time string ("2026-12-02T20:45", optional seconds) as that
// wall time in the given IANA zone, returning the instant.
export function zonedDate(isoLocal: string, tz: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(isoLocal)
  if (!m) return new Date(isoLocal)
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0))
  let guess = wall
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
  for (let i = 0; i < 3; i++) {
    const parts = dtf.formatToParts(new Date(guess))
    const obj: Record<string, string> = {}
    for (const p of parts) obj[p.type] = p.value
    const asWall = Date.UTC(+obj.year, +obj.month - 1, +obj.day, +obj.hour, +obj.minute, +obj.second)
    guess -= asWall - wall
  }
  return new Date(guess)
}
