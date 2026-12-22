/** Русское склонение: plural(3, ['день', 'дня', 'дней']) === 'дня'. */
export function plural(n: number, forms: [string, string, string]): string {
  const n10 = Math.abs(n) % 10
  const n100 = Math.abs(n) % 100
  if (n10 === 1 && n100 !== 11) return forms[0]
  if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return forms[1]
  return forms[2]
}

/** «14 дней», «1 день», «22 дня». */
export function daysLabel(n: number): string {
  const d = Math.max(0, Math.floor(n))
  return `${d} ${plural(d, ['день', 'дня', 'дней'])}`
}

/** «14 дней, 6 часов» (минуты добавляются только в первые сутки). */
export function elapsedLabel(ms: number): string {
  const totalMin = Math.floor(Math.max(0, ms) / 60000)
  const days = Math.floor(totalMin / 1440)
  const hours = Math.floor((totalMin % 1440) / 60)
  const minutes = totalMin % 60

  const parts: string[] = [daysLabel(days)]
  parts.push(`${hours} ${plural(hours, ['час', 'часа', 'часов'])}`)
  if (days === 0) {
    parts.push(`${minutes} ${plural(minutes, ['минута', 'минуты', 'минут'])}`)
  }
  return parts.join(', ')
}

/** ISO → значение для <input type="datetime-local"> в локальном времени. */
export function isoToLocalInput(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
  return (
    `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}` +
    `T${pad(local.getHours())}:${pad(local.getMinutes())}`
  )
}

/** Значение datetime-local → ISO. */
export function localInputToIso(value: string): string {
  if (!value) return new Date().toISOString()
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString()
}
