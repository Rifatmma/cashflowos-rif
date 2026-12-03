// A sales export covering more than one day.
//   npx -y tsx --conditions=react-server tests/easyeat-range.test.mts
//
// This used to throw "Export one day at a time", and 10-30 October therefore
// never landed: RM 38,813.70 and 3,801 dishes missing from the books, and the
// file discarded along with the message (owner, 31 Oct 2026).
//
// The refusal was not wrong about the data — the export aggregates the range
// and has no date column, so the days cannot be separated. It was wrong about
// what to do: refusing does not make them separable, it loses them.

import { parseDishReport, daysBetween, ReportError } from '../lib/easyeat'
import { salesFiledFor, salesDaysOf, missingSalesDays, SALES_KIND } from '../lib/sales'

let bad = 0
const ok = (m: string) => console.log(`ok   ${m}`)
const is = (c: boolean, m: string) => (c ? ok(m) : (bad++, console.log(`FAIL ${m}`)))

// The real file's shape, down to the column names.
const sheet = (title: string) => [
  ['', '', title],
  ['SR NO.', 'CATEGORY', 'SUB-CATEGORY', 'ITEM CODE', 'ITEM NAME', 'VARIATION OPTIONS',
   'QUANTITY', 'AVG PRICE PER DISH IN ORDER', 'TOTAL', 'AVAILABILITY'],
  ['1', 'Rice', 'Rice', '-', 'Jasmine Rice', '(Normal plate)', '708', '3', '2124', 'Unavailable'],
  ['2', 'Tomyum', 'Tomyum', '-', 'Tomyum Chicken', '(Kuah Merah)', '99', '14.18', '1404', 'Unavailable'],
  ['Thanks & Regards'],
]

// ── the range that was refused ─────────────────────────────────────────────
{
  const rep = parseDishReport(sheet('DISH REPORT OVER TIME 2026-10-10-2026-10-30'))
  is(rep.date === '2026-10-10', 'the first day of the range is kept')
  is(rep.to === '2026-10-30', 'and the last')
  is(rep.days === 21, '21 days, counted inclusively — 10th to 30th is 21, not 20')
  is(rep.total === 3528, 'and the money is read rather than refused')
}
{
  const rep = parseDishReport(sheet('DISH REPORT OVER TIME 2026-09-21-2026-09-21'))
  is(rep.days === 1 && rep.to === rep.date, 'a single-day export is still a single day')
}
{
  // EasyEat drops the title row from CSV; the name carries the range.
  const rows = sheet('').slice(1)
  const rep = parseDishReport(rows, 'jaosamut-Dish_Report_Over_Time-2026-10-10-2026-10-30_1.xlsx')
  is(rep.days === 21 && rep.to === '2026-10-30', 'the range is read from the file name too')
}
{
  const rep = parseDishReport(sheet('DISH REPORT OVER TIME 2026-10-30-2026-10-10'))
  is(rep.date === '2026-10-10' && rep.to === '2026-10-30', 'a range written backwards is straightened out')
}
{
  const rep = parseDishReport(sheet('DISH REPORT OVER TIME'))
  is(rep.date === '' && rep.days === 1, 'no dates at all still leaves the day to the uploader')
}
{
  let threw = false
  try { parseDishReport([['SR NO.', 'ITEM NAME', 'QUANTITY', 'TOTAL']]) } catch (e) { threw = e instanceof ReportError }
  is(threw, 'a file with no dish rows is still refused — that one really is unusable')
}

// ── counting days ──────────────────────────────────────────────────────────
{
  is(daysBetween('2026-10-10', '2026-10-30') === 21, 'inclusive, so 21')
  is(daysBetween('2026-10-10', '2026-10-10') === 1, 'one day is one day')
  is(daysBetween('2026-10-30', '2026-10-10') === 1, 'a backwards pair falls back to 1 rather than a negative')
  is(daysBetween('', '') === 1, 'and missing dates do not produce NaN')
}

// ── the reminders must not chase days already filed ────────────────────────
const rangeRow = {
  category: 'cash_in',
  due_date: '2026-10-10',
  meta: { kind: SALES_KIND, sales_date: '2026-10-10', sales_to: '2026-10-30', sales_days: 21 },
}
{
  is(salesDaysOf(rangeRow).length === 21, 'one range row accounts for all 21 of its days')
  is(salesFiledFor([rangeRow], '2026-10-20'), 'a day in the middle of the range counts as filed')
  is(salesFiledFor([rangeRow], '2026-10-30'), 'and the last day')
  is(!salesFiledFor([rangeRow], '2026-10-31'), 'but the day after is not')
  is(!salesFiledFor([rangeRow], '2026-10-09'), 'nor the day before')
}
{
  const missing = missingSalesDays([rangeRow], '2026-10-30', 7)
  is(missing.length === 0, 'the brief does not ask again for a week the range already covers')
}
{
  const missing = missingSalesDays([rangeRow], '2026-11-02', 7)
  is(missing.join() === '2026-10-31,2026-11-01,2026-11-02',
     'and still names the days after the range that really are missing')
}
{
  const single = { category: 'cash_in', due_date: '2026-10-09', meta: { kind: SALES_KIND, sales_date: '2026-10-09' } }
  is(salesDaysOf(single).length === 1, 'a normal single-day row is unaffected')
  is(salesFiledFor([single], '2026-10-09'), 'and still reads as filed')
}

console.log(bad ? `\n${bad} failed` : '\nall passed')
process.exit(bad ? 1 : 0)
