export type ConcreteTimeOfDay = 'morning' | 'day' | 'sunset' | 'night'

export type TimeOfDaySetting = 'auto' | ConcreteTimeOfDay

export interface SobrietyState {
  /** ISO-строка даты и времени начала трезвости. */
  startDate: string
  /** Лучшая серия в целых днях. */
  bestStreakDays: number
  /** Режим предпросмотра: номер дня для симуляции (null — реальный счётчик). */
  simulateDay: number | null
  /** Переключатель времени суток. */
  timeOverride: TimeOfDaySetting
  /** Текущее время в миллисекундах (обновляется тиком). */
  now: number
}
