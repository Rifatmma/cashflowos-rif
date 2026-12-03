// A kinetic-type reel built from a Moving Walls article, cut to a beat grid.
//
//   npx -y tsx --conditions=react-server scripts/kinetic-reel.mts            9:16
//   npx -y tsx --conditions=react-server scripts/kinetic-reel.mts --square   1:1
//   npx -y tsx --conditions=react-server scripts/kinetic-reel.mts --wide     16:9
//
// Source: /blog/tokyo-dooh-how-digital-landscape-creates-new-opportunities-
// for-advertisers. The article carries no statistics, so none are invented:
// the one counter is FOUR PREFECTURES, which the article names.
//
// WHY THIS IS A NEW RENDERER rather than a patch on article-reel.mts. The
// owner's reference was measured, not eyeballed: 15 cuts in 29 seconds,
// shots from 0.46s to 6.54s, every cut landing on a beat of a 120bpm track,
// an energy dip at 24s and then four cuts in two seconds into the lockup.
// The first reel cut wherever a sentence happened to end, at a near-uniform
// three and a half seconds. That is not a tuning difference — the timeline
// was driven by the wrong thing. Here the BEAT GRID drives the picture, and
// the voice is placed onto it.
//
// What the reference does that the first reel did not, each implemented
// below: letters dropping with overshoot; type slammed in from the side with
// motion blur; circle wipes and a full-bleed colour change on most beats; an
// odometer whose digits roll as strips; a strikethrough drawn live; a data
// line that decodes; a scrolling marquee; a tick ruler; a blackout breath
// before a stutter burst; the burst's words accumulating in a corner; a
// scale punch on every cut; and a whoosh, a hit or a tick under each of them.

import { spawn } from 'node:child_process'
import { writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { createCanvas, GlobalFonts, Path2D as NodePath2D } from '@napi-rs/canvas'
import ffmpegPath from 'ffmpeg-static'
import { ease, at, lerp, clamp01 } from '../lib/mw-motion'
import { render as renderAudio, toWav, type Voice } from '../lib/mw-score'
import { speak } from '../lib/mw-voice'
import { buildNarration, mixUnder } from '../lib/mw-vo-mix'
import { usePath2D, drawMark, drawChevron, drawWaveBand, drawDots, markHeight, chevronHeight } from '../lib/mw-brand'
import { drawIcon } from '../lib/mw-icons'

usePath2D(NodePath2D as any)
const FONT_DIR = 'C:/Users/MOVING WELLS/mw-social'
for (const f of ['Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold', 'Black', 'BoldItalic', 'SemiBoldItalic']) {
  const p = `${FONT_DIR}/Poppins-${f}.ttf`
  if (existsSync(p)) GlobalFonts.registerFromPath(p, 'Poppins')
}

// ── format ─────────────────────────────────────────────────────────────────
type Fmt = 'vertical' | 'square' | 'wide'
const FMT: Fmt = process.argv.includes('--wide') ? 'wide'
  : process.argv.includes('--square') ? 'square' : 'vertical'
const [W, H] = ({ vertical: [1080, 1920], square: [1080, 1080], wide: [1920, 1080] } as const)[FMT]
const FPS = 30
const OUT = 'C:/Users/MOVING WELLS/mw-social/kinetic'
mkdirSync(OUT, { recursive: true })

const u = (n: number) => Math.round(W * n)         // horizontal
const v = (n: number) => Math.round(H * n)         // vertical
const m = (n: number) => Math.round(Math.min(W, H) * n)   // size, either way

/** The display size for a word that must fill the width, per format. */
const HERO = { vertical: 0.19, square: 0.15, wide: 0.105 }[FMT]

// ── palette (Visual Identity Guidelines p11) ───────────────────────────────
const NAVY = '#1B1E2B'
const BLUE = '#2554A2'
const SKY = '#66C9F3'
const ICE = '#BFE7FB'
const PAPER = '#F5F8FC'
const SUN = '#FEDA24'
const BLACK = '#0B0D14'

// ── the beat grid ──────────────────────────────────────────────────────────
const BPM = 120
const BEAT = 60 / BPM            // 0.5s
const b = (n: number) => n * BEAT

type ShotKind =
  | 'drop' | 'pair' | 'slam' | 'train' | 'strike' | 'odometer'
  | 'idea' | 'black' | 'burst' | 'lockup'

type Shot = {
  kind: ShotKind
  from: number          // beat
  beats: number
  bg: string
  ink: string
  chapter: string
  wipe?: boolean        // enter with a circle wipe instead of a hard cut
  text?: string
  sub?: string
  sub2?: string
  accum?: string[]      // words already said in the burst
  italic?: boolean
}

// 64 beats = 32 seconds, the reference's length plus a beat to land on.
const SHOTS: Shot[] = [
  { kind: 'drop', from: 0, beats: 4, bg: NAVY, ink: '#FFFFFF', chapter: '01 — THE CITY',
    text: 'TOKYO.', sub: '35.6762° N · 139.6503° E · 東京' },
  { kind: 'pair', from: 4, beats: 4, bg: BLUE, ink: '#FFFFFF', chapter: '01 — THE CITY', wipe: true,
    text: 'TOKYO', sub: 'DOOH' },
  { kind: 'slam', from: 8, beats: 4, bg: PAPER, ink: NAVY, chapter: '02 — THE SCREENS',
    text: 'SHIBUYA.', sub: 'MEGA WALL VISION · NEXT TO 109' },
  { kind: 'slam', from: 12, beats: 4, bg: SKY, ink: NAVY, chapter: '02 — THE SCREENS',
    text: 'SHINJUKU.', sub: 'SOUTHERN TERRACE VISION' },
  { kind: 'train', from: 16, beats: 6, bg: NAVY, ink: '#FFFFFF', chapter: '03 — THE JOURNEY',
    text: 'Above the', sub: 'train doors.' },
  { kind: 'strike', from: 22, beats: 8, bg: PAPER, ink: NAVY, chapter: '04 — THE IDEA', wipe: true,
    text: 'Not different', sub: 'screens.', sub2: 'Different moments.' },
  { kind: 'odometer', from: 30, beats: 10, bg: NAVY, ink: '#FFFFFF', chapter: '05 — THE REACH',
    text: '4', sub: 'PREFECTURES', sub2: 'TOKYO · KANAGAWA · SAITAMA · CHIBA' },
  { kind: 'idea', from: 40, beats: 6, bg: ICE, ink: NAVY, chapter: '06 — THE PLAN', wipe: true,
    text: 'One idea.', sub: 'Every screen.' },
  { kind: 'black', from: 46, beats: 2, bg: BLACK, ink: '#FFFFFF', chapter: '' },
  { kind: 'burst', from: 48, beats: 2, bg: PAPER, ink: NAVY, chapter: '07 — HOW',
    text: 'LOCATION.', accum: [] },
  { kind: 'burst', from: 50, beats: 2, bg: BLUE, ink: '#FFFFFF', chapter: '07 — HOW',
    text: 'FORMAT.', accum: ['LOCATION.'] },
  { kind: 'burst', from: 52, beats: 2, bg: NAVY, ink: '#FFFFFF', chapter: '07 — HOW',
    text: 'MOMENT.', accum: ['LOCATION.', 'FORMAT.'] },
  { kind: 'burst', from: 54, beats: 2, bg: SKY, ink: NAVY, chapter: '07 — HOW', italic: true,
    text: 'Planned.', accum: ['LOCATION.', 'FORMAT.', 'MOMENT.'] },
  { kind: 'lockup', from: 56, beats: 8, bg: PAPER, ink: NAVY, chapter: '',
    text: 'Tokyo DOOH,', sub: 'with Moving Walls.', sub2: 'MOVING WALLS SSP × JEKI MASTRUM' },
]
const TOTAL_BEATS = 64
const TOTAL = b(TOTAL_BEATS)

// ── narration, placed ON the grid ──────────────────────────────────────────
//
// The reference has no voice; the owner asked for one. So the voice is
// sparse and every line starts on a beat, and a line that would overrun the
// next one is caught here rather than discovered in the edit.
type VoLine = { beat: number; say: string }
const VO: VoLine[] = [
  { beat: 1, say: 'Tokyo.' },
  { beat: 8, say: 'Shibuya.' },
  { beat: 12, say: 'Shinjuku.' },
  { beat: 16, say: 'And right above the train doors.' },
  { beat: 22, say: "These aren't different screens. They're different moments." },
  { beat: 31, say: 'Four prefectures. One plan.' },
  { beat: 40, say: 'One idea, adapted to every screen.' },
  // The burst words are spoken one per shot, each on its own beat.
  { beat: 48, say: 'Location.' },
  { beat: 50, say: 'Format.' },
  { beat: 52, say: 'Moment.' },
  { beat: 57, say: 'Tokyo D O O H, with Moving Walls.' },
]

console.log('narrating…')
const placed: { file: string; start: number; dur: number }[] = []
for (let i = 0; i < VO.length; i++) {
  const l = VO[i]
  const file = `${OUT}/vo${String(i).padStart(2, '0')}.mp3`
  const s = await speak(l.say, file, 'ava', '+10%')
  const start = b(l.beat)
  const next = i + 1 < VO.length ? b(VO[i + 1].beat) : TOTAL
  if (start + s.dur > next + 0.05) {
    console.warn(`  ! line ${i} runs ${(start + s.dur - next).toFixed(2)}s into the next: "${l.say}"`)
  }
  placed.push({ file, start, dur: s.dur })
  await new Promise(r => setTimeout(r, 300))
}

// ── the score ──────────────────────────────────────────────────────────────
const voices: Voice[] = []
const breakdown = [46, 48]          // beats with no drums: the breath
for (let n = 0; n < TOTAL_BEATS - 6; n++) {
  if (n >= breakdown[0] && n < breakdown[1]) continue
  const t = b(n)
  const inBurst = n >= 48 && n < 56
  voices.push({ kind: 'kick', at: t, gain: n < 4 ? 0.6 : inBurst ? 1.1 : 0.9 })
  if (n >= 4) voices.push({ kind: 'hat', at: t + BEAT / 2, gain: inBurst ? 0.75 : 0.5 })
  if (n >= 8 && n % 2 === 0) voices.push({ kind: 'hat', at: t + BEAT / 4, gain: 0.28 })
  if (n >= 8 && n % 4 === 0) voices.push({ kind: 'sub', at: t, dur: BEAT * 1.9, hz: 49, gain: 0.85 })
}
// A hit on every cut; a whoosh where something slams in or wipes.
for (const s of SHOTS) {
  const t = b(s.from)
  if (s.kind === 'black') continue
  voices.push({ kind: 'hit', at: t, hz: s.kind === 'burst' ? 150 : 190, gain: s.kind === 'burst' ? 1.0 : 0.7 })
  if (s.kind === 'slam' || s.kind === 'burst' || s.wipe) {
    voices.push({ kind: 'whoosh', at: Math.max(0, t - 0.16), dur: 0.3, gain: 0.85 })
  }
}
voices.push({ kind: 'swell', at: 0, dur: 2.2, hz: 98, gain: 0.9 })
voices.push({ kind: 'impact', at: b(1), gain: 1.1 })               // the TOKYO burst
voices.push({ kind: 'riser', at: b(42), dur: b(4), gain: 0.85 })     // into the breath
voices.push({ kind: 'impact', at: b(48), gain: 1.25 })               // out of it
voices.push({ kind: 'impact', at: b(56), gain: 1.3 })                // the lockup
voices.push({ kind: 'swell', at: b(56), dur: b(8), hz: 98, gain: 1.1 })
// Ticks: the coordinate line decoding, and the odometer rolling over.
for (let i = 0; i < 14; i++) voices.push({ kind: 'tick', at: b(1) + 0.15 + i * 0.045, gain: 0.5 })
for (let i = 0; i < 18; i++) voices.push({ kind: 'tick', at: b(30) + 0.3 + i * 0.07, gain: 0.55 })

console.log('mixing…')
const music = renderAudio(voices, TOTAL)
const narration = await buildNarration(placed.map(p => ({ file: p.file, start: p.start })), TOTAL)
const mixed = mixUnder(music.left, music.right, narration, 0.9, 1.3)
writeFileSync(`${OUT}/mix.wav`, toWav(mixed.left, mixed.right))

// ── drawing ────────────────────────────────────────────────────────────────
const canvas = createCanvas(W, H)
const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D
const scratch = createCanvas(W, H)
const sctx = scratch.getContext('2d') as unknown as CanvasRenderingContext2D

const PAD = m(0.075)
const SAFE_TOP = PAD * 1.9
const SAFE_BOTTOM = H - PAD * 2.2
const MID = (SAFE_TOP + SAFE_BOTTOM) / 2

const isDark = (c: string) => c === NAVY || c === BLUE || c === BLACK

function font(weight: number | string, px: number, italic = false) {
  return `${italic ? 'italic ' : ''}${weight} ${Math.round(px)}px Poppins`
}

/** Shrink a size until the text fits the width it has. */
function fit(c: CanvasRenderingContext2D, text: string, want: number, maxW: number, weight: number | string, italic = false) {
  let px = want
  for (let i = 0; i < 30; i++) {
    c.font = font(weight, px, italic)
    if (c.measureText(text).width <= maxW) return px
    px *= 0.95
  }
  return px
}

function tracked(c: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, sp: number, fill: string, align: 'left' | 'right' | 'center' = 'left') {
  c.font = font(600, px)
  c.fillStyle = fill
  c.textAlign = 'left'
  let w = 0
  for (const ch of text) w += c.measureText(ch).width + sp
  w -= sp
  let cx = align === 'left' ? x : align === 'right' ? x - w : x - w / 2
  for (const ch of text) { c.fillText(ch, cx, y); cx += c.measureText(ch).width + sp }
  return w
}

/** A data line that resolves character by character, like the reference's coordinates. */
function decode(text: string, k: number, seed = 1): string {
  const glyphs = '0123456789ABCDEF·°/#*'
  const done = Math.floor(text.length * clamp01(k))
  let out = ''
  for (let i = 0; i < text.length; i++) {
    if (i < done || text[i] === ' ') out += text[i]
    else out += glyphs[Math.floor(Math.abs(Math.sin((i + 1) * 12.9898 * seed + k * 40)) * glyphs.length) % glyphs.length]
  }
  return out
}

/**
 * Type slammed in from the side with a motion smear.
 *
 * The blur is drawn, not filtered: several ghost copies trailing the
 * direction of travel at falling opacity. It reads as motion blur and does
 * not depend on a canvas filter implementation.
 */
function slamText(c: CanvasRenderingContext2D, text: string, cx: number, y: number, px: number,
  fill: string, k: number, dir: 1 | -1, weight: number | string = 900, italic = false) {
  if (k <= 0) return
  const e = ease.outExpo(clamp01(k))
  const travel = W * 0.85
  const x = cx - dir * travel * (1 - e)
  const speed = (1 - e)                  // high early, zero on landing
  c.font = font(weight, px, italic)
  c.textAlign = 'center'
  c.fillStyle = fill
  const ghosts = Math.round(8 * speed)
  for (let g = ghosts; g >= 1; g--) {
    c.save()
    c.globalAlpha *= 0.09 * (1 - g / (ghosts + 1))
    c.fillText(text, x + dir * g * px * 0.16 * speed, y)
    c.restore()
  }
  c.save()
  c.globalAlpha *= clamp01(e * 1.4)
  c.fillText(text, x, y)
  c.restore()
}

/** Letters dropping in one after another, overshooting and settling. */
function dropLetters(c: CanvasRenderingContext2D, text: string, cx: number, y: number, px: number,
  fill: string, t: number, t0: number, weight: number | string = 900) {
  c.font = font(weight, px)
  c.textAlign = 'left'
  const widths = [...text].map(ch => c.measureText(ch).width)
  let x = cx - widths.reduce((a, w) => a + w, 0) / 2
  ;[...text].forEach((ch, i) => {
    const k = clamp01((t - t0 - i * 0.055) / 0.42)
    if (k > 0) {
      const e = ease.outBack(k)
      c.save()
      c.globalAlpha *= clamp01(k * 3)
      c.translate(x + widths[i] / 2, y)
      c.rotate((1 - e) * (i % 2 ? 0.18 : -0.18))
      c.translate(0, -(1 - e) * px * 0.9)
      c.fillStyle = fill
      c.fillText(ch, -widths[i] / 2, 0)
      c.restore()
    }
    x += widths[i]
  })
}

/**
 * The burst on a hit: the brand chevron flung outward in a ring.
 *
 * The reference fires a sunburst; this brand's equivalent mark is the
 * chevron, so the energy is the same and the shape is ours.
 */
function chevronBurst(c: CanvasRenderingContext2D, cx: number, cy: number, k: number, colour: string) {
  if (k <= 0 || k >= 1) return
  const n = 10
  const r = lerp(m(0.04), m(0.62), ease.outExpo(k))
  const size = m(0.09) * (1 - k * 0.5)
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    c.save()
    c.globalAlpha *= (1 - k) * 0.85
    c.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
    c.rotate(a)
    drawChevron(c, -size / 2, -chevronHeight(size) / 2, size, colour)
    c.restore()
  }
}

/** One digit as a rolling strip of 0–9, smeared while it moves. */
function rollDigit(c: CanvasRenderingContext2D, value: number, x: number, y: number, px: number, fill: string) {
  const cell = px * 1.05
  const pos = value % 10
  c.save()
  c.beginPath()
  c.rect(x - px, y - px * 0.92, px * 2, cell)
  c.clip()
  c.font = font(900, px)
  c.textAlign = 'center'
  c.fillStyle = fill
  const frac = pos - Math.floor(pos)
  const moving = frac > 0.01 && frac < 0.99
  for (let d = -1; d <= 2; d++) {
    const digit = (Math.floor(pos) + d + 10) % 10
    const dy = (d - frac) * cell
    if (moving) {
      for (let g = 1; g <= 4; g++) {
        c.save(); c.globalAlpha *= 0.12
        c.fillText(String(digit), x, y + dy - g * px * 0.07)
        c.restore()
      }
    }
    c.fillText(String(digit), x, y + dy)
  }
  c.restore()
}

/** Persistent editorial chrome, as in the reference. */
function chrome(c: CanvasRenderingContext2D, t: number, shot: Shot) {
  const dark = isDark(shot.bg)
  const ink = dark ? 'rgba(191,231,251,.6)' : 'rgba(27,30,43,.5)'
  const px = m(0.016)
  const sp = px * 0.28
  tracked(c, 'MOVING WALLS · TOKYO DOOH', PAD, PAD, px, sp, ink)
  if (shot.chapter) tracked(c, shot.chapter, W - PAD, PAD, px, sp, ink, 'right')
  const f = Math.floor((t % 1) * FPS)
  tracked(c, `00:00:${String(Math.floor(t)).padStart(2, '0')}:${String(f).padStart(2, '0')}`, PAD, H - PAD * 0.6, px, sp, ink)
  tracked(c, 'NO BOUNDARIES', W - PAD, H - PAD * 0.6, px, sp, dark ? 'rgba(254,218,36,.85)' : 'rgba(37,84,162,.7)', 'right')
  // Progress rule.
  const ry = H - PAD * 1.05
  c.fillStyle = dark ? 'rgba(255,255,255,.14)' : 'rgba(27,30,43,.12)'
  c.fillRect(PAD, ry, W - PAD * 2, Math.max(2, m(0.003)))
  c.fillStyle = dark ? SKY : BLUE
  c.fillRect(PAD, ry, (W - PAD * 2) * clamp01(t / TOTAL), Math.max(2, m(0.003)))
}

function ground(c: CanvasRenderingContext2D, shot: Shot, t: number) {
  c.fillStyle = shot.bg
  c.fillRect(0, 0, W, H)
  // A vignette, which is most of what makes the reference's grounds feel
  // lit rather than flat.
  const g = c.createRadialGradient(W / 2, H * 0.45, m(0.1), W / 2, H * 0.5, Math.max(W, H) * 0.75)
  g.addColorStop(0, 'rgba(255,255,255,0)')
  g.addColorStop(1, isDark(shot.bg) ? 'rgba(0,0,0,.42)' : 'rgba(27,30,43,.09)')
  c.fillStyle = g
  c.fillRect(0, 0, W, H)
  if (shot.kind !== 'black') {
    c.save()
    c.globalAlpha = isDark(shot.bg) ? 0.16 : 0.32
    drawDots(c, 0, 0, W, H, {
      colours: isDark(shot.bg) ? [SKY, ICE] : [BLUE, '#FFFFFF'],
      density: FMT === 'wide' ? 13 : 9, link: 0.16, time: t * 1.4, seed: shot.from,
    })
    c.restore()
  }
}

// ── the shots ──────────────────────────────────────────────────────────────
function drawShot(c: CanvasRenderingContext2D, shot: Shot, t: number) {
  const l = t - b(shot.from)
  const dark = isDark(shot.bg)
  ground(c, shot, t)

  if (shot.kind === 'drop') {
    const px = fit(c, shot.text!, u(HERO * 1.25), W - PAD * 2, 900)
    // The burst fires on beat 1, from where the word lands.
    chevronBurst(c, W / 2, MID, clamp01((l - b(1)) / 0.7), SKY)
    // The mark turns slowly above the word for the whole shot.
    c.save()
    c.translate(W / 2, MID - px * 1.15)
    c.rotate(l * 0.6)
    const mw = m(0.11)
    drawChevron(c, -mw / 2, -chevronHeight(mw) / 2, mw, SUN)
    c.restore()
    dropLetters(c, shot.text!, W / 2, MID + px * 0.35, px, '#FFFFFF', t, b(shot.from) + 0.05)
    const dk = clamp01((l - 0.5) / 1.1)
    if (dk > 0) tracked(c, decode(shot.sub!, dk, 3), W / 2, MID + px * 1.15, m(0.022), m(0.006), 'rgba(191,231,251,.75)', 'center')
  }

  else if (shot.kind === 'pair') {
    const px = fit(c, shot.text!, u(HERO * 1.05), W - PAD * 2, 900)
    slamText(c, shot.text!, W / 2, MID - px * 0.25, px, '#FFFFFF', clamp01(l / 0.45), 1)
    const xk = at(l, 0.35, 0.3, ease.outBack)
    if (xk > 0) {
      c.save(); c.globalAlpha *= xk
      c.font = font(600, px * 0.38); c.textAlign = 'center'; c.fillStyle = SUN
      c.fillText('×', W / 2, MID + px * 0.35)
      c.restore()
    }
    slamText(c, shot.sub!, W / 2, MID + px * 1.15, px * 0.92, ICE, clamp01((l - 0.5) / 0.45), -1, 900)
  }

  else if (shot.kind === 'slam') {
    const px = fit(c, shot.text!, u(HERO * 1.08), W - PAD * 2, 900)
    slamText(c, shot.text!, W / 2, MID + px * 0.32, px, shot.ink, clamp01(l / 0.42), shot.from % 8 === 0 ? 1 : -1)
    // A rule wipes under the word, then the place's screen decodes under it.
    const rk = at(l, 0.35, 0.4, ease.outQuart)
    const rw = m(0.16) * rk
    c.fillStyle = dark ? SUN : BLUE
    c.fillRect(W / 2 - rw / 2, MID + px * 0.62, rw, Math.max(4, m(0.007)))
    const dk = clamp01((l - 0.55) / 0.8)
    if (dk > 0) tracked(c, decode(shot.sub!, dk, shot.from), W / 2, MID + px * 1.15,
      m(0.024), m(0.007), dark ? 'rgba(191,231,251,.9)' : 'rgba(27,30,43,.7)', 'center')
  }

  else if (shot.kind === 'train') {
    // Train windows streaming past, behind the type: the "daily journey".
    const ww = m(0.2), wh = m(0.13), gap = m(0.045)
    const speed = W * 1.6
    const off = ((l * speed) % (ww + gap))
    const wy = MID - v(FMT === 'wide' ? 0.27 : 0.2)
    c.save()
    c.globalAlpha = 0.22
    for (let x = -ww - off; x < W + ww; x += ww + gap) {
      c.fillStyle = SKY
      c.fillRect(x, wy, ww, wh)
      c.fillStyle = 'rgba(255,255,255,.35)'
      c.fillRect(x, wy, ww * 0.25, wh)
    }
    c.restore()
    const isz = m(0.2)
    const ik = at(l, 0.05, 0.55, ease.outQuart)
    drawIcon(c, 'transit', W / 2 - isz / 2, wy + wh / 2 - isz / 2 + (1 - ik) * m(0.05), isz, SKY, ik, 6.5)
    const px = fit(c, 'train doors.', u(HERO * 0.62), W - PAD * 2, 800)
    slamText(c, shot.text!, W / 2, MID + px * 0.6, px * 0.8, 'rgba(191,231,251,.95)', clamp01((l - 0.5) / 0.4), -1, 700)
    slamText(c, shot.sub!, W / 2, MID + px * 1.75, px, '#FFFFFF', clamp01((l - 0.85) / 0.4), 1, 900)
  }

  else if (shot.kind === 'strike') {
    const px = fit(c, 'Not different', u(HERO * 0.62), W - PAD * 2, 800)
    const y1 = MID - px * 0.9
    const ak = at(l, 0.05, 0.4, ease.outQuart)
    c.save(); c.globalAlpha *= ak
    c.font = font(700, px); c.textAlign = 'center'; c.fillStyle = shot.ink
    c.fillText(shot.text!, W / 2, y1 + (1 - ak) * px * 0.3)
    c.restore()
    // "screens." — then struck through, live, on a beat.
    const sk = at(l, 0.3, 0.4, ease.outQuart)
    c.save(); c.globalAlpha *= sk
    c.font = font(700, px); c.textAlign = 'center'; c.fillStyle = shot.ink
    const sw = c.measureText(shot.sub!).width
    c.fillText(shot.sub!, W / 2, y1 + px * 1.15)
    c.restore()
    const lineK = at(l, b(2), 0.35, ease.outQuart)
    if (lineK > 0) {
      c.strokeStyle = '#E03A36'
      c.lineWidth = Math.max(5, px * 0.09)
      c.lineCap = 'round'
      c.beginPath()
      c.moveTo(W / 2 - sw / 2 - px * 0.08, y1 + px * 0.82)
      c.lineTo(W / 2 - sw / 2 - px * 0.08 + (sw + px * 0.16) * lineK, y1 + px * 0.82 - px * 0.06 * lineK)
      c.stroke()
    }
    // The replacement, italic, in the accent of the brand.
    const rk = clamp01((l - b(3)) / 0.45)
    if (rk > 0) {
      const rpx = fit(c, shot.sub2!, u(HERO * 0.7), W - PAD * 2, 800, true)
      slamText(c, shot.sub2!, W / 2, y1 + px * 1.15 + rpx * 1.55, rpx, BLUE, rk, 1, 800, true)
    }
  }

  else if (shot.kind === 'odometer') {
    // A tick ruler draws across the top: a timeline being measured.
    const rk = at(l, 0.1, 0.9, ease.outQuart)
    const rx = PAD, rw = (W - PAD * 2) * rk, ry = SAFE_TOP + v(0.015)
    c.strokeStyle = 'rgba(191,231,251,.5)'
    c.lineWidth = Math.max(1, m(0.0018))
    for (let x = 0; x < rw; x += m(0.012)) {
      const tall = Math.round(x / m(0.012)) % 5 === 0
      c.beginPath(); c.moveTo(rx + x, ry); c.lineTo(rx + x, ry + (tall ? m(0.03) : m(0.015))); c.stroke()
    }
    // The digit rolls from 0 through to 4 with a long settle.
    const roll = ease.count(clamp01((l - 0.3) / 1.4)) * 4
    const px = m(FMT === 'wide' ? 0.42 : 0.5)
    const cy = MID - px * 0.05
    rollDigit(c, roll, W / 2, cy, px, '#FFFFFF')
    const lk = at(l, 1.2, 0.5, ease.outQuart)
    c.save(); c.globalAlpha *= lk
    tracked(c, shot.sub!, W / 2, cy + px * 0.3, m(0.034), m(0.012), SKY, 'center')
    c.restore()
    // The four prefectures, a pin each, landing in turn.
    const names = ['TOKYO', 'KANAGAWA', 'SAITAMA', 'CHIBA']
    const span = W - PAD * 2
    const py = cy + px * 0.62
    names.forEach((n, i) => {
      const k = at(l, 1.7 + i * 0.25, 0.45, ease.outBack)
      if (k <= 0) return
      const x = PAD + span * ((i + 0.5) / names.length)
      const ps = m(0.06)
      c.save(); c.globalAlpha *= clamp01(k)
      c.translate(0, (1 - k) * m(0.03))
      drawIcon(c, 'pin', x - ps / 2, py - ps, ps, SUN, clamp01(k), 7)
      tracked(c, n, x, py + m(0.04), m(0.018), m(0.004), 'rgba(255,255,255,.9)', 'center')
      c.restore()
    })
    // A marquee along the foot.
    const mk = at(l, 2.4, 0.4)
    if (mk > 0) {
      c.save(); c.globalAlpha *= mk * 0.9
      const msg = 'ONE PLAN, FOUR PREFECTURES  +  ONE PLAN, FOUR PREFECTURES  +  '
      c.font = font(600, m(0.02))
      const mw = c.measureText(msg).width
      const mx = -((l * m(0.16)) % mw)
      tracked(c, msg + msg, mx, SAFE_BOTTOM - v(0.01), m(0.02), m(0.006), SUN)
      c.restore()
    }
  }

  else if (shot.kind === 'idea') {
    const px = fit(c, 'Every screen.', u(HERO * 0.78), W - PAD * 2, 900)
    slamText(c, shot.text!, W / 2, MID - px * 0.25, px, shot.ink, clamp01(l / 0.42), -1)
    const sk = clamp01((l - b(2)) / 0.42)
    slamText(c, shot.sub!, W / 2, MID + px * 0.95, px, BLUE, sk, 1, 900, true)
    // The wave band sweeps in under the pair once both are down.
    drawWaveBand(c, 0, MID + px * 1.55, W, {
      height: m(0.045), colours: [BLUE, SKY], reveal: at(l, b(3), 0.9), offset: l * m(0.3),
    })
  }

  else if (shot.kind === 'black') {
    // The breath before the burst: almost nothing, and the mark's chevron
    // pulsing once, small, in the middle.
    const p = Math.sin(clamp01(l / b(2)) * Math.PI)
    const mw = m(0.05) * (0.8 + p * 0.4)
    c.save(); c.globalAlpha = p
    drawChevron(c, W / 2 - mw / 2, MID - chevronHeight(mw) / 2, mw, SUN)
    c.restore()
  }

  else if (shot.kind === 'burst') {
    // The words already said, collecting small in the corner.
    const apx = m(0.03)
    shot.accum!.forEach((w, i) => {
      c.save(); c.globalAlpha = 0.55
      c.font = font(800, apx); c.textAlign = 'left'; c.fillStyle = shot.ink
      c.fillText(w, PAD, SAFE_TOP + apx * (1.2 + i * 1.15))
      c.restore()
    })
    const px = fit(c, shot.text!, u(HERO * 1.2), W - PAD * 1.4, 900, shot.italic)
    slamText(c, shot.text!, W / 2, MID + px * 0.35, px, shot.ink, clamp01(l / 0.28),
      shot.from % 4 === 0 ? 1 : -1, shot.italic ? 800 : 900, shot.italic)
    // Step counter, as the reference does.
    const idx = (shot.from - 48) / 2 + 1
    tracked(c, `0${idx} / 04`, W / 2, SAFE_BOTTOM - v(0.02), m(0.02), m(0.006),
      dark ? 'rgba(191,231,251,.7)' : 'rgba(27,30,43,.5)', 'center')
  }

  else if (shot.kind === 'lockup') {
    const mk = at(l, 0.05, 0.75, ease.outExpo)
    const mw = m(FMT === 'wide' ? 0.36 : 0.5) * lerp(1.25, 1, mk)
    const mh = markHeight(mw)
    const top = MID - mh - v(0.04)
    c.save(); c.globalAlpha *= mk
    const g = c.createLinearGradient(W / 2 - mw / 2, 0, W / 2 + mw / 2, 0)
    g.addColorStop(0, '#55BFEA'); g.addColorStop(0.45, '#1B64B3'); g.addColorStop(1, '#1C212F')
    drawMark(c, W / 2 - mw / 2, top, mw, g)
    c.restore()
    chevronBurst(c, W / 2, top + mh / 2, clamp01(l / 0.9), BLUE)
    const px = fit(c, 'with Moving Walls.', u(HERO * 0.5), W - PAD * 2, 800)
    const k1 = at(l, 0.6, 0.45, ease.outQuart)
    c.save(); c.globalAlpha *= k1
    c.font = font(800, px); c.textAlign = 'center'; c.fillStyle = NAVY
    c.fillText(shot.text!, W / 2, MID + px * 1.05 + (1 - k1) * px * 0.4)
    c.restore()
    const k2 = at(l, 0.9, 0.45, ease.outQuart)
    c.save(); c.globalAlpha *= k2
    c.font = font(800, px, true); c.textAlign = 'center'; c.fillStyle = BLUE
    c.fillText(shot.sub!, W / 2, MID + px * 2.2 + (1 - k2) * px * 0.4)
    c.restore()
    const dk = clamp01((l - 1.4) / 1.0)
    if (dk > 0) tracked(c, decode(shot.sub2!, dk, 7), W / 2, MID + px * 3.3, m(0.019), m(0.006), 'rgba(27,30,43,.55)', 'center')
    drawWaveBand(c, 0, SAFE_BOTTOM - m(0.06), W, {
      height: m(0.045), colours: [BLUE, SKY], reveal: at(l, 1.2, 1.2), offset: l * m(0.25),
    })
    // Out on the last beat.
    const out = at(l, b(7), b(1), ease.inQuad)
    if (out > 0) { c.fillStyle = `rgba(11,13,20,${out})`; c.fillRect(0, 0, W, H) }
  }

  if (shot.kind !== 'black') chrome(c, t, shot)
}

/** Which shot is on screen, and the one before it for a wipe. */
function shotAt(t: number) {
  let i = SHOTS.length - 1
  for (let k = 0; k < SHOTS.length; k++) {
    if (t < b(SHOTS[k].from + SHOTS[k].beats)) { i = k; break }
  }
  return i
}

function frame(t: number) {
  const i = shotAt(t)
  const shot = SHOTS[i]
  const l = t - b(shot.from)

  // A scale punch on every cut: in at 4% over a fifth of a second.
  const punch = 1 + 0.045 * (1 - ease.outCubic(clamp01(l / 0.22)))

  const wipeK = shot.wipe && i > 0 ? ease.inOutCubic(clamp01(l / 0.42)) : 1
  if (wipeK < 1) {
    // Previous shot underneath, frozen at its last moment; this one inside
    // a circle that grows from the centre.
    drawShot(ctx, SHOTS[i - 1], b(shot.from) - 0.001)
    sctx.clearRect(0, 0, W, H)
    drawShot(sctx, shot, t)
    ctx.save()
    ctx.beginPath()
    ctx.arc(W / 2, H / 2, Math.hypot(W, H) * 0.55 * wipeK, 0, Math.PI * 2)
    ctx.clip()
    ctx.drawImage(scratch as any, 0, 0)
    ctx.restore()
    return
  }

  sctx.clearRect(0, 0, W, H)
  drawShot(sctx, shot, t)
  ctx.fillStyle = shot.bg
  ctx.fillRect(0, 0, W, H)
  ctx.save()
  ctx.translate(W / 2, H / 2)
  ctx.scale(punch, punch)
  ctx.translate(-W / 2, -H / 2)
  ctx.drawImage(scratch as any, 0, 0)
  ctx.restore()

  // A white flash on the hardest hits.
  const flashAt = [b(1), b(48), b(56)].find(h => t >= h && t < h + 0.2)
  if (flashAt !== undefined) {
    const k = 1 - (t - flashAt) / 0.2
    ctx.fillStyle = `rgba(255,255,255,${0.32 * k})`
    ctx.fillRect(0, 0, W, H)
  }
}

// ── encode ─────────────────────────────────────────────────────────────────
const name = FMT === 'wide' ? 'tokyo-16x9' : FMT === 'square' ? 'tokyo-1x1' : 'tokyo-9x16'
const ff = spawn(ffmpegPath as string, [
  '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
  '-i', `${OUT}/mix.wav`,
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart',
  `${OUT}/${name}.mp4`,
], { stdio: ['pipe', 'ignore', 'pipe'] })
let err = ''
ff.stderr.on('data', d => { err += d.toString() })
const done = new Promise<void>((res, rej) => ff.on('close', c => (c === 0 ? res() : rej(new Error(err.slice(-1400))))))

const frames = Math.round(TOTAL * FPS)
for (let f = 0; f < frames; f++) {
  frame(f / FPS)
  const buf = Buffer.from(ctx.getImageData(0, 0, W, H).data.buffer)
  if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r))
  if (f % 150 === 0) console.log(`  ${f}/${frames}`)
}
ff.stdin.end()
await done
console.log('wrote', `${OUT}/${name}.mp4`)
