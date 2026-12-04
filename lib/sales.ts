// Daily sales from the POS -- the shared rules for "has a day's sales arrived?".
//
// One cash_in row per business day, written by the POS import:
//   category 'cash_in', status 'paid', meta.kind 'daily_sales', meta.sales_date.
// The nightly reminder, the morning brief and the Cash Out food-cost card all read
// through these helpers, so the three can never disagree about whether a day is in.
//
// Pure functions: no server imports, safe to test directly.
import { addDays } from './period'

export const SALES_KIND = 'daily_sales'

type Row = { category: string | null; due_date?: string | null; meta?: any }

export const isSalesRow = (r: Row) => r.category === 'cash_in' && r.meta?.kind === SALES_KIND

export const salesDayOf = (r: Row): string => String(r.meta?.sales_date || r.due_date || '')

/** The last day a row covers. Same as the first unless it is a range import. */
export const salesLastDayOf = (r: Row): string => String(r.meta?.sales_to || salesDayOf(r))

/**
 * Every business day a row accounts for.
 *
 * A multi-day EasyEat export is one row covering many days, because that
 * export aggregates the range and cannot be split. Without this, the nightly
 * reminder and the morning brief would chase twenty-one days that are already
 * filed — and a reminder that asks for something already sent is how a team
 * learns to ignore reminders (owner, 31 Oct 2026).
 */
export function salesDaysOf(r: Row): string[] {
  const from = salesDayOf(r)
  if (!from) return []
  const to = salesLastDayOf(r)
  if (!to || to <= from) return [from]
  const out: string[] = []
  // Bounded: a typo in an export must not spin this up for ten years.
  for (let d = from, i = 0; d <= to && i < 400; d = addDays(d, 1), i++) out.push(d)
  return out
}

/**
 * Has the owner started using the POS import at all? The reminders stay silent
 * until they have: nagging someone to send a file the system cannot yet read is
 * worse than no reminder, and teaches them to ignore the next one.
 */
export const salesImportInUse = (rows: Row[]) => rows.some(isSalesRow)

export const salesFiledFor = (rows: Row[], day: string) =>
  rows.some(r => isSalesRow(r) && salesDaysOf(r).includes(day))

/**
 * The most recent business days, up to and including `through`, with no sales.
 * Bounded to a short look-back so one forgotten week does not turn every morning
 * brief into a list -- and never earlier than the first day ever imported, so a
 * business that started importing yesterday is not told it is missing all of
 * last month.
 */
export function missingSalesDays(rows: Row[], through: string, lookBack = 7): string[] {
  const days = rows.filter(isSalesRow).flatMap(salesDaysOf).filter(Boolean).sort()
  if (days.length === 0) return []
  const first = days[0]
  const have = new Set(days)
  const out: string[] = []
  for (let i = lookBack - 1; i >= 0; i--) {
    const d = addDays(through, -i)
    if (d >= first && !have.has(d)) out.push(d)
  }
  return out
}
