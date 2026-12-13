"use client"

import * as React from "react"

import { Skeleton } from "@/components/ui/skeleton"
import type { NumberStyle } from "@/lib/format"
import { useMergedRef } from "@/lib/refs"
import { cn } from "@/lib/utils"

import {
  axisStyleFor,
  axisText,
  barPath,
  chart,
  describePoint,
  exact,
  gridLine,
  halo,
  holdsZero,
  labelText,
  noteLane,
  niceScale,
  noteLaneCount,
  paintFill,
  placeNotes,
  resolveNotes,
  paintStroke,
  spreadLabels,
  thinLabels,
  tickLabels,
  toTracks,
  useArrived,
  useChartText,
  usePoints,
  useTextWidth,
  useWidth,
  zeroLine,
  type ChartDatum,
  type ChartLabels,
  type ChartBand,
  type MoneyOptions,
  type ChartMarker,
  type ChartSeries,
  type ChartState,
  type ChartPaint,
  type ChartTrack,
} from "./chart"

export interface BarChartProps extends Omit<React.ComponentPropsWithoutRef<"div">, "title" | "children"> {
  /** `{ label, value }` for one series, or `{ label, values: { [key]: n } }` with `series`. `null` or a missing key is no data, never zero. */
  data: ChartDatum[]
  /** `{ key, label, color, compare }`. Slots go series-1 to series-6 in this order; a comparison is a grey dashed marker. */
  series?: ChartSeries[]
  /** One bar per category with the series stacked in it. Only when the parts make a whole. */
  stacked?: boolean
  /** For a stack: `auto` names two to four stacked series beside the last bar, `end` names every one, `none` leaves it to the legend. */
  labels?: ChartLabels
  /** What the chart shows: its accessible name and the hidden table's caption. Inside a ChartFigure, the figure's heading. */
  title?: string
  /** The takeaway in one sentence: the chart's accessible description. Inside a ChartFigure, the figure's takeaway. */
  summary?: string
  /** `loading` shows a skeleton the chart's size; `empty` and `error` show their message in its place. */
  state?: ChartState
  /** What the empty state says. Shown by itself whenever there is no data. */
  empty?: string
  /** What the error state says. Name the system that failed. */
  error?: string
  /** Adds Try again to the error state. */
  onRetry?: () => void
  /** The chart's height in px, category labels included. */
  height?: number
  /** The exact number style: tooltip, announcement and hidden table. */
  format?: NumberStyle
  /** The rounded style on the axis. Defaults to the compact form of `format`. */
  axisFormat?: NumberStyle
  /** The hidden table's first column heading. */
  labelHeading?: string
  /** An ISO currency code for the chart's money, when it is not the product's own: an AUD business charting USD costs. */
  currency?: MoneyOptions["currency"]
  /** How the currency is written on every figure of the chart: `regional` gives A$ and US$, so two dollars are never confused. The product's own by default. */
  currencyDisplay?: MoneyOptions["currencyDisplay"]
  /** Stretches of the x axis to shade, by the data's own labels: an outage, provisional days. Each is named on the chart, in the hidden table and in each point's announcement. */
  bands?: ChartBand[]
  /** Events or points on the x axis, by the data's own labels, each named the same way. With `value` the point itself is marked on the left axis. */
  markers?: ChartMarker[]
  /**
   * Makes the bars choosable: opens a record, filters the page. Enter or Space on the bar the arrow keys are on, or a click or tap
   * on one. The bar is named the way the chart already announces it, its label and exact value, and the chart's description says
   * Enter chooses. Without it nothing is pressable and the bars are not tab stops: one stop, the arrow keys inside it, as ever.
   */
  onBarActivate?: (bar: BarActivation) => void
}

/** What a chosen bar tells the page. `series` is the series' key when one bar was clicked in a grouped chart, and missing when a whole category was chosen by keyboard. */
export interface BarActivation {
  index: number
  label: string
  series?: string
  /** The bar's own value when one bar is meant (or the chart has one series), else null. */
  value: number | null
  /** Every series' value at this label, by key. */
  values: Record<string, number | null>
}

const TOP = 10
const AXIS = 24
const BAR_MAX = 26
const GAP = 2
const RADIUS = 4

interface Bar {
  key: string
  d: string
  paint: ChartPaint
  series: string
  index: number
}

function layout(
  tracks: ChartTrack[],
  categories: string[],
  width: number,
  height: number,
  stacked: boolean,
  labels: ChartLabels,
  measure: (text: string) => number,
  axisFormat: NumberStyle,
  format: NumberStyle,
  top: number,
  notes: ReturnType<typeof resolveNotes>,
  lanes: number,
  money?: MoneyOptions
) {
  const n = categories.length
  const plain = tracks.filter((t) => !t.compare && t.kind === "bar")
  const lineTracks = tracks.filter((t) => !t.compare && t.kind === "line")
  const compare = tracks.filter((t) => t.compare)
  const domain: number[] = []
  // Lines on the left axis share it with the bars; lines on the right have a scale of their own.
  for (const t of lineTracks) if (t.axis === "left") for (const v of t.values) if (v !== null) domain.push(v)
  const rightTracks = lineTracks.filter((t) => t.axis === "right")
  for (let i = 0; i < n; i++) {
    let pos = 0
    let neg = 0
    for (const t of plain) {
      const v = t.values[i]
      if (v === null) continue
      if (!stacked) domain.push(v)
      else if (v > 0) pos += v
      else neg += v
    }
    if (stacked) domain.push(pos, neg)
    for (const t of compare) if (t.values[i] !== null) domain.push(t.values[i] as number)
  }

  const plotH = Math.max(48, height - top - AXIS)
  const scale = niceScale(domain, plotH)
  const tickText = tickLabels(scale.ticks, axisFormat, format, money)
  const gutter = Math.ceil(Math.max(16, ...tickText.map(measure))) + 8
  const y = (v: number) => top + ((scale.hi - v) / (scale.hi - scale.lo)) * plotH
  // The right axis, when a line asks for it: its own rounded scale, in the style of its first series.
  const rightValues = rightTracks.flatMap((t) => t.values.filter((v): v is number => v !== null))
  const rScale = rightTracks.length ? niceScale(rightValues, plotH, holdsZero(rightValues, false)) : null
  const rFormat = rightTracks[0]?.format ?? format
  const rText = rScale ? tickLabels(rScale.ticks, axisStyleFor(rFormat), rFormat, money) : []
  const gutterR = rScale ? Math.ceil(Math.max(16, ...rText.map(measure))) + 8 : 0
  const yRight = (v: number) => (rScale ? top + ((rScale.hi - v) / (rScale.hi - rScale.lo)) * plotH : 0)

  // A stack of two to four is named beside its last bar, when the chart is wide enough to keep the plot.
  let last = -1
  for (let i = n - 1; i >= 0 && last < 0; i--) if (plain.some((t) => t.values[i] !== null && t.values[i] !== 0)) last = i
  const named = stacked && labels !== "none" && last >= 0 && (labels === "end" || (plain.length >= 2 && plain.length <= 4))
  const labelW = named ? Math.max(...plain.map((t) => measure(t.label))) : 0
  const barWidth = (band: number) => (stacked ? Math.min(BAR_MAX, band * 0.6) : Math.max(1, Math.min(BAR_MAX, (band * 0.72 - GAP * (plain.length - 1)) / Math.max(1, plain.length))))
  let right = 0
  let direct = named && width >= 280
  if (direct) {
    right = labelW + 8
    for (let k = 0; k < 3; k++) {
      const band = (width - gutter - right) / n
      const slack = (band - barWidth(band)) / 2 + band * (n - 1 - last)
      right = Math.max(0, Math.ceil(8 + labelW - slack))
    }
    if (width - gutter - right < width * 0.55) {
      direct = false
      right = 0
    }
  }
  const plotW = Math.max(24, width - gutter - right - gutterR)
  const band = plotW / n
  const bw = barWidth(band)
  const groupW = stacked ? bw : bw * plain.length + GAP * (plain.length - 1)
  const groupLeft = (i: number) => gutter + band * i + (band - groupW) / 2
  const zero = y(0)

  const bars: Bar[] = []
  const ends: Array<{ key: string; label: string; mid: number; right: number }> = []
  for (let i = 0; i < n; i++) {
    if (!stacked) {
      plain.forEach((t, j) => {
        const v = t.values[i]
        if (v === null) return
        const x = groupLeft(i) + j * (bw + GAP)
        // A real zero is a flat mark on the baseline; a missing value has no mark at all.
        const d = v === 0 ? barPath(x, bw, zero, zero - 2, 0) : barPath(x, bw, zero, y(v), RADIUS)
        bars.push({ key: `${t.key}-${i}`, d, paint: t.paint, series: t.key, index: i })
      })
      continue
    }
    let pos = 0
    let neg = 0
    const parts: Array<{ t: ChartTrack; from: number; to: number }> = []
    for (const t of plain) {
      const v = t.values[i]
      if (v === null || v === 0) continue
      const from = v > 0 ? pos : neg
      if (v > 0) pos += v
      else neg += v
      parts.push({ t, from, to: from + v })
    }
    const outerUp = [...parts].reverse().find((p) => p.to > 0)
    const outerDown = [...parts].reverse().find((p) => p.to < 0)
    const x = groupLeft(i)
    for (const p of parts) {
      const up = p.to > 0
      const end = y(p.to)
      const base = y(p.from) + (p.from === 0 ? 0 : up ? -GAP : GAP)
      if ((up ? base - end : end - base) < 0.75) continue
      bars.push({ key: `${p.t.key}-${i}`, d: barPath(x, bw, base, end, p === outerUp || p === outerDown ? RADIUS : 0), paint: p.t.paint, series: p.t.key, index: i })
      if (i === last) ends.push({ key: p.t.key, label: p.t.label, mid: (base + end) / 2, right: x + bw })
    }
  }

  const markers = compare.flatMap((t) =>
    t.values.flatMap((v, i) => (v === null ? [] : [{ key: `${t.key}-${i}`, x1: groupLeft(i) - 4, x2: groupLeft(i) + groupW + 4, y: y(v) }]))
  )

  const placed = direct ? spreadLabels(ends.map((e) => e.mid), 16, top, top + plotH) : []
  const named2 = direct
    ? ends.map((e, k) => {
        const x = e.right + 8
        const moved = Math.abs(placed[k] - e.mid) > 2
        return { key: e.key, text: e.label, x, y: placed[k], leader: moved ? ([e.right + 1, e.mid, x - 3, placed[k]] as const) : null }
      })
    : []

  const r2 = (v: number) => Math.round(v * 100) / 100
  const lines = lineTracks.map((t) => {
    const at = t.axis === "right" ? yRight : y
    const runs: Array<Array<[number, number]>> = []
    let run: Array<[number, number]> = []
    t.values.forEach((v, i) => {
      if (v === null) {
        if (run.length) runs.push(run)
        run = []
      } else run.push([r2(gutter + band * (i + 0.5)), r2(at(v))])
    })
    if (run.length) runs.push(run)
    return { key: t.key, paint: t.paint, axis: t.axis, paths: runs.filter((p) => p.length > 1).map((p) => `M${p.map(([a, b]) => `${a},${b}`).join("L")}`), dots: runs.filter((p) => p.length === 1).map((p) => p[0]), all: runs.flat() }
  })

  // Bands and markers where the data's labels are, with their words in the lanes above the plot.
  const bandPx = notes.bands.map((b) => ({ x0: gutter + band * b.i0, x1: gutter + band * (b.i1 + 1), label: b.label }))
  const markerPx = notes.markers.map((m) => ({ x: gutter + band * (m.i + 0.5), label: m.label, cy: m.value === null ? null : Math.max(top, Math.min(top + plotH, y(m.value))) }))
  const where = placeNotes([...bandPx.map((b) => ({ x0: b.x0 + 4, x1: b.x1, label: b.label })), ...markerPx.map((m) => ({ x0: m.x + 8, x1: m.x, label: m.label }))], measure, gutter, gutter + plotW, lanes)
  const placedBands = bandPx.map((b, k) => ({ ...b, text: where[k].text, full: where[k].full, tx: where[k].x, lane: where[k].lane }))
  const placedMarkers = markerPx.map((m, k) => ({ ...m, text: where[bandPx.length + k].text, full: where[bandPx.length + k].full, tx: where[bandPx.length + k].x, lane: where[bandPx.length + k].lane }))

  const centres = categories.map((_, i) => gutter + band * (i + 0.5))
  const widths = categories.map((c) => measure(c))
  // A label centred under its bar unless that would push it out of the chart; thinning measures each
  // label where it will actually sit.
  const anchors = centres.map((c, i): "start" | "middle" | "end" => (c - widths[i] / 2 < 0 ? "start" : c + widths[i] / 2 > width ? "end" : "middle"))
  const middles = centres.map((c, i) => (anchors[i] === "start" ? widths[i] / 2 : anchors[i] === "end" ? width - widths[i] / 2 : c))
  const xLabels = thinLabels(middles, widths, "both").map((i) => ({ i, anchor: anchors[i], x: anchors[i] === "start" ? 0 : anchors[i] === "end" ? width : centres[i] }))

  return {
    top,
    gutter,
    gutterR,
    plotW,
    plotH,
    band,
    lines,
    rightTicks: rScale ? rScale.ticks.map((v, k) => ({ value: v, y: Math.round(yRight(v)) + 0.5, label: rText[k] })) : [],
    bands: placedBands,
    markerNotes: placedMarkers,
    zero,
    groupLeft,
    groupW,
    ticks: scale.ticks.map((v, k) => ({ value: v, y: Math.round(y(v)) + 0.5, label: tickText[k] })),
    bars,
    markers,
    direct: named2,
    xLabels,
    indexAt: (x: number) => Math.max(0, Math.min(n - 1, Math.floor((x - gutter) / band))),
  }
}

/** Amounts across categories or days, grouped or stacked, drawn in SVG from data. */
export const BarChart = React.forwardRef<HTMLDivElement, BarChartProps>(function BarChart(
  {
    data,
    series,
    stacked = false,
    labels = "auto",
    title,
    summary,
    state = "ready",
    empty,
    error,
    onRetry,
    height = 240,
    format = "number",
    axisFormat,
    labelHeading = "Category",
    currency,
    currencyDisplay,
    bands,
    markers,
    onBarActivate,
    className,
    ...rest
  },
  ref
) {
  const [own, width] = useWidth<HTMLDivElement>()
  const merged = useMergedRef(ref, own)
  const probe = React.useRef<HTMLSpanElement | null>(null)
  const measure = useTextWidth(probe)
  const text = useChartText(title, summary, `Use the Left and Right arrow keys to move through the bars.${typeof onBarActivate === "function" ? " Press Enter or Space to choose one." : ""}`)
  // One series with no `series` list is named after the chart, the figure's heading inside a ChartFigure.
  const tracks = React.useMemo(() => toTracks(data, series, text.caption ?? "Value"), [data, series, text.caption])
  const plain = tracks.filter((t) => !t.compare && t.kind === "bar")
  const single = tracks.length === 1
  const withTotal = stacked && plain.length > 1
  const categories = data.map((d) => d.label)
  const hasData = tracks.some((t) => t.values.some((v) => v !== null))
  const view: ChartState = state === "ready" && !hasData ? "empty" : state
  const announce = useArrived(view === "error")
  const style = axisFormat ?? axisStyleFor(format)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const notes = React.useMemo(() => resolveNotes(categories, bands, markers), [categories.join("\u0000"), bands, markers])
  // Provisional places, before the gutter is known, so the lanes the notes need are counted from where they will sit.
  const provBand = Math.max(1, (width - 64) / Math.max(1, categories.length))
  const provX = (i: number) => 48 + provBand * (i + 0.5)
  const lanes = notes.any ? noteLaneCount([...notes.bands.map((b) => ({ x0: 48 + provBand * b.i0 + 4, label: b.label })), ...notes.markers.map((m) => ({ x0: provX(m.i) + 8, label: m.label }))], measure, 48, width - 16) : 0
  const top = TOP + lanes * noteLane
  const money = React.useMemo<MoneyOptions>(() => ({ currency, currencyDisplay }), [currency, currencyDisplay])
  const valueOf = (t: ChartTrack, i: number) => exact(t.values[i], t.format ?? format, money)

  const totalAt = (i: number) => {
    const parts = plain.map((t) => t.values[i]).filter((v): v is number => v !== null)
    return parts.length ? parts.reduce((a, b) => a + b, 0) : null
  }
  const points = usePoints(data.length, (i) =>
    describePoint(
      categories[i],
      tracks.map((t) => ({ label: t.label, value: valueOf(t, i) })),
      i,
      data.length,
      single,
      withTotal ? exact(totalAt(i), format, money) : undefined
    ) + (notes.words(i).length ? ` ${notes.words(i).join(", ")}.` : "")
  )

  const geo = React.useMemo(
    () => (view === "ready" ? layout(tracks, categories, width, height, stacked, labels, measure, style, format, top, notes, lanes, money) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, tracks, data, width, height, stacked, labels, measure, style, format, top, notes, lanes, money]
  )

  const choosable = typeof onBarActivate === "function"
  const activate = (index: number, seriesKey?: string) => {
    if (!choosable || index < 0 || index >= data.length) return
    const values = Object.fromEntries(tracks.map((t) => [t.key, t.values[index]]))
    const one = seriesKey !== undefined ? tracks.find((t) => t.key === seriesKey) : single ? tracks[0] : undefined
    onBarActivate?.({ index, label: categories[index], series: seriesKey, value: one ? one.values[index] : null, values })
  }

  // A point past the end of new data is no point at all.
  const active = points.active !== null && points.active < data.length ? points.active : null
  return (
    <div ref={merged} data-slot="bar-chart" data-state={view} className={cn("@container relative flex w-full min-w-0 flex-col gap-3", className)} {...rest}>
      <span ref={probe} aria-hidden="true" className="invisible absolute type-caption tabular-nums" />
      {text.hidden}
      {view !== "ready" || !geo ? (
        <chart.Status
          state={view === "ready" ? "empty" : view}
          height={height}
          icon="ChartColumn"
          empty={empty}
          error={error}
          onRetry={onRetry}
          label={text.caption}
          announce={announce}
          loading={
            // Bars where the bars will be, rather than one block the chart's size: less mass in dark.
            <div aria-hidden="true" className="flex size-full items-end justify-around pb-6">
              {[46, 64, 52, 78, 60, 88, 70].map((h, i) => (
                <Skeleton key={i} className="w-6 rounded-t-xs rounded-b-none" style={{ height: `${h}%` }} />
              ))}
            </div>
          }
        />
      ) : (
        <>
          {tracks.length > 1 ? <chart.Legend tracks={tracks} mark="bar" /> : null}
          <div className="relative w-full" style={{ height }}>
            <div
              data-slot="chart-plot"
              role="application"
              aria-roledescription="chart"
              aria-labelledby={text.labelledBy}
              aria-label={text.labelledBy ? undefined : "Bar chart"}
              aria-describedby={text.describedBy}
              tabIndex={0}
              onKeyDown={(e) => {
                if (choosable && active !== null && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault()
                  activate(active)
                  return
                }
                points.onKeyDown(e)
              }}
              onClick={(e) => {
                if (!choosable) return
                const el = e.currentTarget
                const rect = el.getBoundingClientRect()
                const scale = rect.width ? el.offsetWidth / rect.width : 1
                const bar = (e.target as Element).closest?.("[data-series]")
                activate(geo.indexAt((e.clientX - rect.left) * scale), bar?.getAttribute("data-series") ?? undefined)
              }}
              onBlur={points.onBlur}
              onPointerMove={(e) => points.fromPointer(e, geo.indexAt)}
              onPointerDown={(e) => points.fromPointer(e, geo.indexAt)}
              onPointerLeave={points.onPointerLeave}
              className={cn("absolute inset-0 touch-pan-y rounded-xs", choosable && "cursor-pointer")}
            >
              <svg width={width} height={height} aria-hidden="true" focusable="false" className="block overflow-visible">
                {active !== null ? (
                  <rect
                    data-slot="chart-active"
                    x={geo.gutter + geo.band * active + 1}
                    y={geo.top}
                    width={Math.max(0, geo.band - 2)}
                    height={geo.plotH}
                    rx="4"
                    className="fill-hover forced-colors:fill-none forced-colors:stroke-[Highlight]"
                  />
                ) : null}
                {geo.ticks.map((t) =>
                  t.value === 0 ? null : (
                    <line key={t.value} data-slot="chart-grid" x1={geo.gutter} x2={geo.gutter + geo.plotW} y1={t.y} y2={t.y} className={gridLine} shapeRendering="crispEdges" />
                  )
                )}
                {geo.ticks.map((t) => (
                  <text key={t.value} data-slot="chart-axis-label" x={geo.gutter - 8} y={t.y} dy="0.32em" textAnchor="end" className={axisText}>
                    {t.label}
                  </text>
                ))}
                <chart.Notes layer="back" bands={geo.bands} markers={[]} top={geo.top - lanes * noteLane} plotTop={geo.top} plotBottom={geo.top + geo.plotH} />
                {geo.bars.map((b) => (
                  <path key={b.key} data-slot="chart-bar" data-series={b.series} data-index={b.index} d={b.d} className={paintFill[b.paint]} />
                ))}
                {geo.markers.map((m) => (
                  <line
                    key={m.key}
                    data-slot="chart-compare"
                    x1={m.x1}
                    x2={m.x2}
                    y1={m.y}
                    y2={m.y}
                    strokeWidth="2"
                    strokeDasharray="4 3"
                    className={paintStroke.compare}
                  />
                ))}
                {geo.lines.map((l) => (
                  <g key={l.key} data-slot="chart-series" data-series={l.key} data-axis={l.axis}>
                    {l.paths.map((d, k) => (
                      <path key={k} data-slot="chart-line" d={d} fill="none" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" className={paintStroke[l.paint]} />
                    ))}
                    {l.all.map(([cx, cy], k) => (
                      <circle key={k} data-slot="chart-dot" cx={cx} cy={cy} r="3.5" strokeWidth="3" paintOrder="stroke" className={cn(paintFill[l.paint], halo)} />
                    ))}
                  </g>
                ))}
                {geo.rightTicks.map((t) => (
                  <text key={`r-${t.value}`} data-slot="chart-axis-label" data-axis="right" x={geo.gutter + geo.plotW + 8} y={t.y} dy="0.32em" textAnchor="start" className={axisText}>
                    {t.label}
                  </text>
                ))}
                <line data-slot="chart-zero" x1={geo.gutter} x2={geo.gutter + geo.plotW} y1={Math.round(geo.zero) + 0.5} y2={Math.round(geo.zero) + 0.5} className={zeroLine} shapeRendering="crispEdges" />
                <chart.Notes layer="front" bands={geo.bands} markers={geo.markerNotes} top={geo.top - lanes * noteLane} plotTop={geo.top} plotBottom={geo.top + geo.plotH} />
                {geo.xLabels.map((l) => (
                  <text key={l.i} data-slot="chart-axis-label" x={l.x} y={geo.top + geo.plotH + 7} dy="0.71em" textAnchor={l.anchor} className={axisText}>
                    {categories[l.i]}
                  </text>
                ))}
                {geo.direct.map((l) => (
                  <g key={l.key}>
                    {l.leader ? <line x1={l.leader[0]} y1={l.leader[1]} x2={l.leader[2]} y2={l.leader[3]} className="stroke-line-strong forced-colors:stroke-[CanvasText]" /> : null}
                    <text data-slot="chart-direct-label" x={l.x} y={l.y} dy="0.32em" strokeWidth="4" strokeLinejoin="round" paintOrder="stroke" className={cn(labelText, halo)}>
                      {l.text}
                    </text>
                  </g>
                ))}
              </svg>
              {active !== null ? (
                <chart.Tooltip
                  from={geo.groupLeft(active)}
                  to={geo.groupLeft(active) + geo.groupW}
                  top={geo.top}
                  left={geo.gutter}
                  right={geo.gutter + geo.plotW}
                  title={notes.words(active).length ? `${categories[active]} · ${notes.words(active).join(", ")}` : categories[active]}
                  single={single}
                  rows={tracks.map((t) => ({
                    key: t.key,
                    paint: t.paint,
                    mark: t.compare ? "dash" : t.kind === "line" ? "line" : "bar",
                    label: t.label,
                    value: valueOf(t, active),
                    missing: t.values[active] === null,
                  }))}
                  total={withTotal ? exact(totalAt(active), format, money) : undefined}
                />
              ) : null}
            </div>
          </div>
          <div data-slot="chart-live" aria-live="polite" aria-atomic="true" className="sr-only">
            {points.said}
          </div>
          <chart.Table
            caption={text.caption}
            labelHeading={labelHeading}
            labels={categories}
            columns={[
              ...tracks.map((t) => ({ key: t.key, label: `${t.label}${t.axis === "right" ? " (right axis)" : ""}`, cells: t.values.map((v) => exact(v, t.format ?? format, money)) })),
              ...(notes.any ? [{ key: "notes", label: "Note", cells: categories.map((_, i) => notes.words(i).join(", ")) }] : []),
              ...(withTotal ? [{ key: "total", label: "Total", cells: categories.map((_, i) => exact(totalAt(i), format, money)) }] : []),
            ]}
          />
        </>
      )}
    </div>
  )
})
