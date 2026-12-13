"use client"

import * as React from "react"

import type { NumberStyle } from "@/lib/format"
import { useMergedRef } from "@/lib/refs"
import { cn } from "@/lib/utils"

import {
  axisStyleFor,
  axisText,
  chart,
  describePoint,
  exact,
  gridLine,
  holdsZero,
  halo,
  labelText,
  noteLane,
  niceScale,
  noteLaneCount,
  paintFill,
  paintStroke,
  paintWash,
  placeNotes,
  resolveNotes,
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

export interface LineChartProps extends Omit<React.ComponentPropsWithoutRef<"div">, "title" | "children"> {
  /** `{ label, value }` for one series, or `{ label, values: { [key]: n } }` with `series`. `null` or a missing key breaks the line. */
  data: ChartDatum[]
  /** `{ key, label, color, compare }`. Slots go series-1 to series-6 in this order; a comparison is grey and dashed. */
  series?: ChartSeries[]
  /** A light fill under the first series. */
  area?: boolean
  /** `auto` names two to four lines at their ends, `end` names every line, `none` leaves it to the legend. */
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
  /** The chart's height in px, period labels included. */
  height?: number
  /** The exact number style: tooltip, announcement and hidden table. */
  format?: NumberStyle
  /** The rounded style on the axis. Defaults to the compact form of `format`. */
  axisFormat?: NumberStyle
  /** The hidden table's first column heading. */
  labelHeading?: string
  /** `none` drops the legend when the lines are named at their ends instead, so the names are not said twice. Where the end labels do not fit (a narrow chart, more than `labels` allows) the legend stays: a line is never left unnamed. */
  legend?: "auto" | "none"
  /** An ISO currency code for the chart's money, when it is not the product's own: an AUD business charting USD costs. */
  currency?: MoneyOptions["currency"]
  /** How the currency is written on every figure of the chart: `regional` gives A$ and US$, so two dollars are never confused. The product's own by default. */
  currencyDisplay?: MoneyOptions["currencyDisplay"]
  /** Stretches of the x axis to shade, by the data's own labels: an outage, provisional days. Each is named on the chart, in the hidden table and in each point's announcement. */
  bands?: ChartBand[]
  /** Events or points on the x axis, by the data's own labels, each named the same way. With `value` the point itself is marked. */
  markers?: ChartMarker[]
}

const TOP = 10
const AXIS = 24
const END = 7

interface Line {
  key: string
  paint: ChartPaint
  compare: boolean
  paths: string[]
  dots: Array<[number, number]>
  wash: string[]
}

function layout(
  tracks: ChartTrack[],
  categories: string[],
  width: number,
  height: number,
  labels: ChartLabels,
  area: boolean,
  measure: (text: string) => number,
  axisFormat: NumberStyle,
  format: NumberStyle,
  top: number,
  notes: ReturnType<typeof resolveNotes>,
  lanes: number,
  money?: MoneyOptions
) {
  const n = categories.length
  const domain = tracks.flatMap((t) => t.values.filter((v): v is number => v !== null))
  const plotH = Math.max(48, height - top - AXIS)
  const scale = niceScale(domain, plotH, holdsZero(domain, area))
  const tickText = tickLabels(scale.ticks, axisFormat, format, money)
  const gutter = Math.ceil(Math.max(16, ...tickText.map(measure))) + 8
  const y = (v: number) => top + ((scale.hi - v) / (scale.hi - scale.lo)) * plotH

  // Two to four lines are named at their ends, down to 280px wide, while the plot keeps most of the width.
  const named = labels !== "none" && (labels === "end" ? tracks.length >= 1 : tracks.length >= 2 && tracks.length <= 4)
  const labelW = named ? Math.max(...tracks.map((t) => measure(t.label))) : 0
  let right = named && width >= 280 ? END + 6 + labelW : END
  let direct = named && width >= 280
  if (direct && width - gutter - right < width * 0.55) {
    direct = false
    right = END
  }
  const plotW = Math.max(24, width - gutter - right)
  const x = (i: number) => gutter + (n > 1 ? (i * plotW) / (n - 1) : plotW / 2)
  // The zero line only where zero is on the scale; a fitted scale has its lowest gridline instead.
  const zero = scale.lo <= 0 && scale.hi >= 0 ? y(0) : null
  const r = (v: number) => Math.round(v * 100) / 100

  const lines: Line[] = tracks.map((t, ti) => {
    const runs: Array<Array<[number, number]>> = []
    let run: Array<[number, number]> = []
    t.values.forEach((v, i) => {
      if (v === null) {
        if (run.length) runs.push(run)
        run = []
      } else run.push([r(x(i)), r(y(v))])
    })
    if (run.length) runs.push(run)
    const first = !t.compare && tracks.findIndex((u) => !u.compare) === ti
    return {
      key: t.key,
      paint: t.paint,
      compare: t.compare,
      paths: runs.filter((p) => p.length > 1).map((p) => `M${p.map(([a, b]) => `${a},${b}`).join("L")}`),
      // A point with no neighbour still shows: a dot, since a line needs two.
      dots: runs.filter((p) => p.length === 1).map((p) => p[0]),
      wash:
        area && first && zero !== null
          ? runs.filter((p) => p.length > 1).map((p) => `M${p[0][0]},${r(zero)}L${p.map(([a, b]) => `${a},${b}`).join("L")}L${p[p.length - 1][0]},${r(zero)}Z`)
          : [],
    }
  })

  const lastOf = (t: ChartTrack) => {
    for (let i = t.values.length - 1; i >= 0; i--) if (t.values[i] !== null) return i
    return -1
  }
  const ends = tracks.map((t) => {
    const i = lastOf(t)
    return { key: t.key, paint: t.paint, compare: t.compare, label: t.label, i, x: i >= 0 ? x(i) : 0, y: i >= 0 ? y(t.values[i] as number) : 0 }
  }).filter((e) => e.i >= 0)
  const placed = direct ? spreadLabels(ends.map((e) => e.y), 16, top, top + plotH) : []
  const tags = direct
    ? ends.map((e, k) => {
        const lx = gutter + plotW + END + 6
        const away = Math.abs(placed[k] - e.y) > 2 || e.i < n - 1
        return { key: e.key, text: e.label, x: lx, y: placed[k], leader: away ? ([e.x + 6, e.y, lx - 4, placed[k]] as const) : null }
      })
    : []

  const centres = categories.map((_, i) => x(i))
  const widths = categories.map((c) => measure(c))
  // A label that would slide under the value axis starts at its point instead; one past the edge ends
  // there. Thinning measures each label where it will actually sit.
  const anchors = centres.map((c, i): "start" | "middle" | "end" => (c - widths[i] / 2 < gutter - 2 ? "start" : c + widths[i] / 2 > width ? "end" : "middle"))
  const middles = centres.map((c, i) => (anchors[i] === "start" ? c + widths[i] / 2 : anchors[i] === "end" ? width - widths[i] / 2 : c))
  const xLabels = thinLabels(middles, widths, true).map((i) => ({ i, anchor: anchors[i], x: anchors[i] === "end" ? width : centres[i] }))

  const step = n > 1 ? plotW / (n - 1) : plotW
  // Bands and markers where the data's labels are, with their words in the lanes above the plot. A band on one point is a step wide.
  const clampX = (v: number) => Math.max(gutter, Math.min(gutter + plotW, v))
  const bandPx = notes.bands.map((b) => ({ x0: clampX(b.i0 === b.i1 ? x(b.i0) - step / 2 : x(b.i0)), x1: clampX(b.i0 === b.i1 ? x(b.i1) + step / 2 : x(b.i1)), label: b.label }))
  const markerPx = notes.markers.map((m) => ({ x: x(m.i), label: m.label, cy: m.value === null ? null : Math.max(top, Math.min(top + plotH, y(m.value))) }))
  const where = placeNotes([...bandPx.map((b) => ({ x0: b.x0 + 4, x1: b.x1, label: b.label })), ...markerPx.map((m) => ({ x0: m.x + 8, x1: m.x, label: m.label }))], measure, gutter, gutter + plotW, lanes)
  const placedBands = bandPx.map((b, k) => ({ ...b, text: where[k].text, full: where[k].full, tx: where[k].x, lane: where[k].lane }))
  const placedMarkers = markerPx.map((m, k) => ({ ...m, text: where[bandPx.length + k].text, full: where[bandPx.length + k].full, tx: where[bandPx.length + k].x, lane: where[bandPx.length + k].lane }))
  return {
    top,
    bands: placedBands,
    markerNotes: placedMarkers,
    gutter,
    plotW,
    plotH,
    zero,
    x,
    y,
    ticks: scale.ticks.map((v, k) => ({ value: v, y: Math.round(y(v)) + 0.5, label: tickText[k] })),
    lines,
    ends: ends.filter((e) => !e.compare),
    tags,
    xLabels,
    indexAt: (px: number) => (n > 1 ? Math.max(0, Math.min(n - 1, Math.round((px - gutter) / step))) : 0),
  }
}

/** A trend over time, with an optional comparison series, drawn in SVG from data. */
export const LineChart = React.forwardRef<HTMLDivElement, LineChartProps>(function LineChart(
  {
    data,
    series,
    area = false,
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
    labelHeading = "Period",
    currency,
    currencyDisplay,
    bands,
    markers,
    legend = "auto",
    className,
    ...rest
  },
  ref
) {
  const [own, width] = useWidth<HTMLDivElement>()
  const merged = useMergedRef(ref, own)
  const probe = React.useRef<HTMLSpanElement | null>(null)
  const measure = useTextWidth(probe)
  const text = useChartText(title, summary, "Use the Left and Right arrow keys to move through the points.")
  // One series with no `series` list is named after the chart, the figure's heading inside a ChartFigure.
  const tracks = React.useMemo(() => toTracks(data, series, text.caption ?? "Value"), [data, series, text.caption])
  const single = tracks.length === 1
  const categories = data.map((d) => d.label)
  const hasData = tracks.some((t) => t.values.some((v) => v !== null))
  const view: ChartState = state === "ready" && !hasData ? "empty" : state
  const announce = useArrived(view === "error")
  const style = axisFormat ?? axisStyleFor(format)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const notes = React.useMemo(() => resolveNotes(categories, bands, markers), [categories.join("\u0000"), bands, markers])
  // Provisional places, before the gutter is known, so the lanes the notes need are counted from where they will sit.
  const provX = (i: number) => 48 + (categories.length > 1 ? (i * (width - 64)) / (categories.length - 1) : (width - 64) / 2)
  const lanes = notes.any ? noteLaneCount([...notes.bands.map((b) => ({ x0: provX(b.i0) + 4, label: b.label })), ...notes.markers.map((m) => ({ x0: provX(m.i) + 8, label: m.label }))], measure, 48, width - 16) : 0
  const top = TOP + lanes * noteLane

  const money = React.useMemo<MoneyOptions>(() => ({ currency, currencyDisplay }), [currency, currencyDisplay])
  const points = usePoints(data.length, (i) =>
    describePoint(
      categories[i],
      tracks.map((t) => ({ label: t.label, value: exact(t.values[i], format, money) })),
      i,
      data.length,
      single
    ) + (notes.words(i).length ? ` ${notes.words(i).join(", ")}.` : "")
  )

  const geo = React.useMemo(
    () => (view === "ready" ? layout(tracks, categories, width, height, labels, area, measure, style, format, top, notes, lanes, money) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, tracks, data, width, height, labels, area, measure, style, format, top, notes, lanes, money]
  )

  // A point past the end of new data is no point at all.
  const active = points.active !== null && points.active < data.length ? points.active : null
  return (
    <div ref={merged} data-slot="line-chart" data-state={view} className={cn("@container relative flex w-full min-w-0 flex-col gap-3", className)} {...rest}>
      <span ref={probe} aria-hidden="true" className="invisible absolute type-caption tabular-nums" />
      {text.hidden}
      {view !== "ready" || !geo ? (
        <chart.Status
          state={view === "ready" ? "empty" : view}
          height={height}
          icon="ChartLine"
          empty={empty}
          error={error}
          onRetry={onRetry}
          label={text.caption}
          announce={announce}
          loading={
            // A soft area where the line will be, rather than one block the chart's size.
            <svg aria-hidden="true" focusable="false" viewBox="0 0 100 100" preserveAspectRatio="none" className="block size-full">
              <path
                data-slot="skeleton"
                d="M0,72 C10,66 18,74 30,62 S50,46 62,52 S82,36 100,30 L100,90 L0,90 Z"
                className="animate-pulse fill-chart-track"
              />
            </svg>
          }
        />
      ) : (
        <>
          {tracks.length > 1 && !(legend === "none" && geo.tags.length > 0) ? <chart.Legend tracks={tracks} mark="line" /> : null}
          <div className="relative w-full" style={{ height }}>
            <div
              data-slot="chart-plot"
              role="application"
              aria-roledescription="chart"
              aria-labelledby={text.labelledBy}
              aria-label={text.labelledBy ? undefined : "Line chart"}
              aria-describedby={text.describedBy}
              tabIndex={0}
              onKeyDown={points.onKeyDown}
              onBlur={points.onBlur}
              onPointerMove={(e) => points.fromPointer(e, geo.indexAt)}
              onPointerDown={(e) => points.fromPointer(e, geo.indexAt)}
              onPointerLeave={points.onPointerLeave}
              className="absolute inset-0 touch-pan-y rounded-xs"
            >
              <svg width={width} height={height} aria-hidden="true" focusable="false" className="block overflow-visible">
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
                {geo.zero !== null ? (
                  <line
                    data-slot="chart-zero"
                    x1={geo.gutter}
                    x2={geo.gutter + geo.plotW}
                    y1={Math.round(geo.zero) + 0.5}
                    y2={Math.round(geo.zero) + 0.5}
                    className={zeroLine}
                    shapeRendering="crispEdges"
                  />
                ) : null}
                <chart.Notes layer="back" bands={geo.bands} markers={[]} top={geo.top - lanes * noteLane} plotTop={geo.top} plotBottom={geo.top + geo.plotH} />
                {geo.lines.flatMap((l) => l.wash.map((d, k) => <path key={`${l.key}-wash-${k}`} data-slot="chart-area" d={d} className={paintWash[l.paint]} />))}
                {active !== null ? (
                  <line
                    data-slot="chart-active"
                    x1={Math.round(geo.x(active)) + 0.5}
                    x2={Math.round(geo.x(active)) + 0.5}
                    y1={geo.top}
                    y2={geo.top + geo.plotH}
                    className="stroke-line-control forced-colors:stroke-[Highlight]"
                    shapeRendering="crispEdges"
                  />
                ) : null}
                {/* Comparisons first, so the series sit on top of them. */}
                {[...geo.lines.filter((l) => l.compare), ...geo.lines.filter((l) => !l.compare)].map((l) => (
                  <g key={l.key} data-slot="chart-series" data-series={l.key}>
                    {l.paths.map((d, k) => (
                      <path
                        key={k}
                        data-slot="chart-line"
                        d={d}
                        fill="none"
                        strokeWidth="2.25"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray={l.compare ? "4 6" : undefined}
                        className={paintStroke[l.paint]}
                      />
                    ))}
                    {l.dots.map(([cx, cy], k) => (
                      <circle key={k} data-slot="chart-dot" cx={cx} cy={cy} r="4" strokeWidth="4" paintOrder="stroke" className={cn(paintFill[l.paint], halo)} />
                    ))}
                  </g>
                ))}
                {/* Markers wear a 2px ring in the surface colour, painted under the fill so the dot keeps its full size. */}
                {geo.ends.map((e) => (
                  <circle key={e.key} data-slot="chart-end" cx={e.x} cy={e.y} r="4" strokeWidth="4" paintOrder="stroke" className={cn(paintFill[e.paint], halo)} />
                ))}
                {active !== null
                  ? tracks.map((t) =>
                      t.values[active] === null ? null : (
                        <circle
                          key={t.key}
                          data-slot="chart-marker"
                          cx={geo.x(active)}
                          cy={geo.y(t.values[active] as number)}
                          r="4.5"
                          strokeWidth="4"
                          paintOrder="stroke"
                          className={cn(paintFill[t.paint], halo)}
                        />
                      )
                    )
                  : null}
                <chart.Notes layer="front" bands={geo.bands} markers={geo.markerNotes} top={geo.top - lanes * noteLane} plotTop={geo.top} plotBottom={geo.top + geo.plotH} />
                {geo.xLabels.map((l) => (
                  <text key={l.i} data-slot="chart-axis-label" x={l.x} y={geo.top + geo.plotH + 7} dy="0.71em" textAnchor={l.anchor} className={axisText}>
                    {categories[l.i]}
                  </text>
                ))}
                {geo.tags.map((l) => (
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
                  from={geo.x(active)}
                  to={geo.x(active)}
                  top={geo.top}
                  left={geo.gutter}
                  right={geo.gutter + geo.plotW}
                  title={notes.words(active).length ? `${categories[active]} · ${notes.words(active).join(", ")}` : categories[active]}
                  single={single}
                  rows={tracks.map((t) => ({
                    key: t.key,
                    paint: t.paint,
                    mark: t.compare ? "dash" : "line",
                    label: t.label,
                    value: exact(t.values[active], format, money),
                    missing: t.values[active] === null,
                  }))}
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
              ...tracks.map((t) => ({ key: t.key, label: t.label, cells: t.values.map((v) => exact(v, format, money)) })),
              ...(notes.any ? [{ key: "notes", label: "Note", cells: categories.map((_, i) => notes.words(i).join(", ")) }] : []),
            ]}
          />
        </>
      )}
    </div>
  )
})
