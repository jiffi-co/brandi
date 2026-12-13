// BarChart's one definition: its README, its preview board and its scripted checks all come from here.
import { chartChecks as c } from "./chart-figure.def.mjs"

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"]
const revenue = [12400.5, 9800, 13150, 14920.25, 16310, 18240]
const callbacks = [3, 2, 0, 4, null, 1, 2, 3]
const money = (v) => c.formatNumber(v, "currency")

export default {
  name: "BarChart",
  group: "Charts",
  job: "Amounts across categories or days, grouped or stacked.",
  status: "proven",
  types: [
    "type ChartSlot = 1 | 2 | 3 | 4 | 5 | 6",
    "type ChartBand = { from: string; to?: string; label: string }",
    "type ChartMarker = { at: string; label: string; value?: number }",
    "type BarActivation = { index: number; label: string; series?: string; value: number | null; values: Record<string, number | null> }",
  ],
  props: [
    { name: "data", type: "Array<{ label: string; value: number | null } | { label: string; values: Record<string, number | null> }>", doc: "One item per category or day. null or a missing key is no data: the bar is skipped, never drawn as zero." },
    { name: "series", type: "Array<{ key: string; label: string; color?: ChartSlot; compare?: boolean; kind?: \"bar\" | \"line\"; axis?: \"left\" | \"right\"; format?: NumberStyle }>", doc: "The series in `values`. Slots go series-1 to series-6 in this order, never by rank. `color` pins a slot so a thing keeps its colour. A seventh series folds into Other. `compare` draws a grey dashed marker." },
    { name: "stacked", type: "boolean", default: "false", doc: "One bar per category, the series stacked in it. Only when the parts make a whole." },
    { name: "labels", type: '"auto" | "end" | "none"', default: '"auto"', doc: "For a stack: auto names two to four stacked series beside the last bar, end names every one, none leaves it to the legend." },
    { name: "title", type: "string", doc: "What the chart shows: its accessible name and the hidden table's caption. Inside a ChartFigure, the figure's heading does this." },
    { name: "summary", type: "string", doc: "The takeaway in one sentence: the chart's accessible description. Inside a ChartFigure, the figure's takeaway." },
    { name: "state", type: '"ready" | "loading" | "empty" | "error"', default: '"ready"', doc: "loading shows a skeleton the chart's size. empty and error show their message in its place." },
    { name: "empty", type: "string", default: '"No data for this period."', doc: "What the empty state says. It shows by itself whenever there is no data." },
    { name: "error", type: "string", doc: "What the error state says. Name the system that failed and what happens next." },
    { name: "onRetry", type: "() => void", doc: "Adds Try again to the error state." },
    { name: "height", type: "number", default: "240", doc: "The chart's height in px, category labels included. The legend sits above it." },
    { name: "format", type: "NumberStyle", default: '"number"', doc: "The exact style for the tooltip, the announcement and the hidden table." },
    { name: "currency", type: "string", doc: "An ISO currency code for the chart's money, when it is not the product's own: an AUD business charting USD costs." },
    { name: "currencyDisplay", type: '"symbol" | "narrowSymbol" | "code" | "regional"', doc: "How the currency is written on every figure of the chart (axes, tooltip, announcement, hidden table, end values): regional gives A$ and US$, so two dollars are never confused; code gives AUD 1,234. The product's own (product.json currencyDisplay, symbol by default) when unset." },
    { name: "bands", type: "ChartBand[]", doc: "Stretches of the x axis to shade, by the data's own labels: { from, to, label }, an outage or provisional days. Each is drawn with a dashed edge at each end and its label written above the plot, so it never rests on the tint, and is named in the hidden table's Note column and in each point's announcement. A label the data does not have is ignored." },
    { name: "markers", type: "ChartMarker[]", doc: "Events or points on the x axis, by the data's own labels: { at, label, value? }. A line with a diamond and its label above the plot; with a value, the point itself is marked on the value axis. Named like a band." },
    { name: "onBarActivate", type: "(bar: BarActivation) => void", doc: "Makes the bars choosable: Enter or Space on the bar the arrow keys are on, or a click or tap on one, calls it with the index, label, the bar's value (when one bar is meant) and every series' value there; `series` names the series' key when one bar was clicked in a grouped chart. The chart's description then says Enter chooses. Without it nothing is pressable and the plot stays one tab stop." },
    { name: "axisFormat", type: "NumberStyle", doc: "The rounded style on the axis. Defaults to the compact form of format: currency becomes compact-currency, number becomes compact." },
    { name: "labelHeading", type: "string", default: '"Category"', doc: "The hidden table's first column heading, such as Month." },
  ],
  notes: {
    Behaviour: [
      "The plot takes focus. Left and Right step through the bars, Home and End jump to the ends, and Escape hides the tooltip. Each step shows the tooltip and is announced through a polite live region: \"Jun: Online 205, Phone 80, Walk-in 36, total 321. 6 of 6.\"",
      "The pointer shows the same tooltip and announces nothing. A tap shows it on a touch screen. The hit area is the whole category band, not the bar.",
      "Screen readers hear the plot's name, the title, then its description: the takeaway and the keys to use. Every number is in the hidden table, whose first column names each row.",
    ],
    Layout: [
      "Fills its container and measures it, never the window. The gutter fits the widest tick, bars stay 26px at most, and category labels thin out so neighbours keep 8px apart.",
      "Direct labels sit beside the last bar, spread apart with leader lines when parts are thin. They drop out under 280px, or when they would squeeze the plot below 55% of the width. The legend always stays.",
    ],
    States: [
      "loading shows skeleton bars the chart's height, and says \"Loading\" and the title once to screen readers. empty shows its message by itself, in the chart's box. error shows its message, with Try again when onRetry is given. It is announced only when it arrives while the person is there.",
      "A missing value has no mark, and says No data in the tooltip, the announcement and the table. A real zero is a flat mark on the baseline, so the two never look alike.",
    ],
    Copy: [
      "The tooltip leads with the value, then the series: \"$12,400.50 This year\". The period heads it.",
      "Empty names the period: \"No invoices in this period.\" Error names the system: \"[Accounting system] is not responding.\"",
    ],
    Rules: [
      "Stack only when the parts make a whole. Bars up to 26px wide, with 4px rounded data ends, square at the baseline, and 2px gaps between stacked parts.",
      "The scale always starts at zero and runs below it for negatives, which hang below a zero line darker than the grid. Horizontal gridlines only, one axis only.",
      "Values are rounded on the axis and exact in the tooltip and the hidden table. They are not printed on the bars.",
      "Series colours go series-1 to series-6 in order and follow the thing. Text never takes a series colour. A comparison is a grey dashed marker in chart-compare.",
      "Sit it on a surface: a ChartFigure or a Card.",
    ],
    Review: [
      "Charts drew missing data as zero, and negative values vanished (round 1).",
      "Charts had no keyboard focus and no text alternative (round 3).",
      "Axis labels fell to 3.07:1 in dark when a chart library renamed its tick element, and neither axe nor the token audit reads SVG text (round 4). The text here is measured in both themes by its own check.",
      "The formatter rounded cents away (round 1): the hidden table must carry $12,400.50, not $12,401.",
    ],
    Accepted: [
      "The plot is role application with the role description chart, so arrow keys reach it while a screen reader is in browse mode. Its description says which keys to use.",
      "Drawn in SVG by the system, not a chart library: the canvas bundle stays light, and the text alternative and contrast are ours to prove.",
      "In forced colours the bars keep their series colours, while text, gridlines and the zero line take the system's colours.",
    ],
  },
  frame: { width: 960, height: 7500 },
  // The arrival example steps through error, ready, error, so a check can prove which errors interrupt.
  state: { phase: 0, chosen: "nothing yet" },
  logic: 'chosenLine: "Chosen: " + self.state.chosen, choose: (b) => self.setState({ chosen: b.label + " / " + (b.series ?? "any") + " / " + b.value + " / " + Object.keys(b.values).join(",") }), retry: () => {}, nextPhase: () => self.setState({ phase: self.state.phase + 1 }), livePhase: ["error", "ready", "error"][Math.min(self.state.phase, 2)]',
  examples: [
    {
      id: "single",
      title: "One series, in a figure",
      layout: "block",
      markup: `<x-import component-from-global-scope="NS.ChartFigure" title="Revenue by month" summary="Revenue has grown every month since February, to [$18,240] in June.">
<x-import component-from-global-scope="NS.BarChart" data="{{revenue}}" format="currency" label-heading="Month"></x-import>
</x-import>`,
      vals: { revenue: months.map((label, i) => ({ label, value: revenue[i] })) },
    },
    {
      id: "stacked",
      title: "Stacked, named beside the last bar",
      layout: "block",
      markup: `<x-import component-from-global-scope="NS.ChartFigure" title="Bookings by channel" summary="Online bookings now make up more than half of all bookings.">
<x-import component-from-global-scope="NS.BarChart" data="{{channels}}" series="{{channelSeries}}" stacked="{{yes}}" label-heading="Month"></x-import>
</x-import>`,
      vals: {
        yes: true,
        channels: months.map((label, i) => ({ label, values: { online: [120, 132, 150, 171, 188, 205][i], phone: [96, 90, 94, 88, 85, 80][i], walkin: [40, 38, 45, 41, 39, 36][i] } })),
        channelSeries: [
          { key: "online", label: "Online" },
          { key: "phone", label: "Phone" },
          { key: "walkin", label: "Walk-in" },
        ],
      },
    },
    {
      id: "grouped",
      title: "Grouped, with a target and a missing month",
      layout: "block",
      markup: `<x-import component-from-global-scope="NS.ChartFigure" title="Jobs completed" summary="[Northside] has beaten its target since March. April's figures for [Harbour] are missing.">
<x-import component-from-global-scope="NS.BarChart" data="{{jobs}}" series="{{jobSeries}}" label-heading="Month"></x-import>
</x-import>`,
      vals: {
        jobs: months.map((label, i) => ({ label, values: { north: [42, 38, 51, 47, 58, 61][i], harbour: [35, 33, 40, null, 44, 49][i], target: [45, 45, 50, 50, 55, 55][i] } })),
        jobSeries: [
          { key: "north", label: "[Northside]" },
          { key: "harbour", label: "[Harbour]" },
          { key: "target", label: "Target", compare: true },
        ],
      },
    },
    {
      id: "zero",
      title: "A real zero, and a missing week",
      layout: "block",
      markup: `<x-import component-from-global-scope="NS.ChartFigure" title="Call-backs per week" summary="No call-backs in week 3. Week 5 has no data: the job system was offline.">
<x-import component-from-global-scope="NS.BarChart" data="{{callbacks}}" height="{{h200}}" label-heading="Week"></x-import>
</x-import>`,
      vals: { h200: 200, callbacks: callbacks.map((value, i) => ({ label: `W${i + 1}`, value })) },
    },
    {
      id: "negative",
      title: "Negative values",
      layout: "block",
      markup: `<x-import component-from-global-scope="NS.ChartFigure" title="Net cash flow" summary="Cash flow turned negative in March and April, then recovered.">
<x-import component-from-global-scope="NS.BarChart" data="{{cash}}" format="currency" label-heading="Month"></x-import>
</x-import>`,
      vals: { cash: months.map((label, i) => ({ label, value: [4200, 2600, -1800, -3150.75, 1900, 5400][i] })) },
    },
    {
      id: "narrow",
      title: "A narrow container",
      width: 340,
      layout: "block",
      markup: `<x-import component-from-global-scope="NS.ChartFigure" title="Daily bookings" summary="Bookings peak on Saturdays.">
<x-import component-from-global-scope="NS.BarChart" data="{{daily}}" height="{{h200}}" label-heading="Day"></x-import>
</x-import>`,
      vals: { daily: Array.from({ length: 14 }, (_, i) => ({ label: `${i + 1} Oct`, value: [18, 22, 25, 21, 30, 44, 12, 19, 23, 27, 24, 33, 47, 14][i] })) },
    },
    {
      id: "bare",
      title: "On its own, with a title and a summary",
      layout: "block",
      markup: `<div style="background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-md); padding: 20px;">
<x-import component-from-global-scope="NS.BarChart" data="{{quotes}}" title="Quotes sent per month" summary="Quotes have held steady at about [40] a month." height="{{h200}}" label-heading="Month"></x-import>
</div>`,
      vals: { quotes: months.map((label, i) => ({ label, value: [41, 38, 44, 40, 39, 42][i] })) },
    },
    {
      id: "states",
      title: "Loading, empty and error",
      layout: "block",
      markup: `<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px;">
<x-import component-from-global-scope="NS.ChartFigure" title="Revenue by month" summary="Revenue, January to June.">
<x-import component-from-global-scope="NS.BarChart" data="{{revenue}}" state="loading" height="{{h160}}"></x-import>
</x-import>
<x-import component-from-global-scope="NS.ChartFigure" title="Revenue by month" summary="Revenue, January to June.">
<x-import component-from-global-scope="NS.BarChart" data="{{none}}" height="{{h160}}" empty="No invoices in this period."></x-import>
</x-import>
<x-import component-from-global-scope="NS.ChartFigure" title="Revenue by month" summary="Revenue, January to June.">
<x-import component-from-global-scope="NS.BarChart" data="{{revenue}}" state="error" height="{{h160}}" error="[Accounting system] is not responding." on-retry="{{retry}}"></x-import>
</x-import>
</div>`,
      vals: { h160: 160, none: [] },
    },
    {
      id: "notes",
      title: "A band, a marker and an event point, named on the chart",
      layout: "block",
      markup: `<x-import component-from-global-scope="NS.ChartFigure" title="Revenue by month, with notes" summary="Revenue dipped in the outage and recovered.">
<x-import component-from-global-scope="NS.BarChart" data="{{noteData}}" format="currency" label-heading="Month" bands="{{noteBands}}" markers="{{noteMarkers}}"></x-import>
</x-import>
<div style="width: 390px; margin-top: 24px;"><x-import component-from-global-scope="NS.BarChart" data="{{noteData}}" format="currency" label-heading="Month" bands="{{noteBands}}" markers="{{noteMarkers}}" title="Narrow, with notes" data-narrow=""></x-import></div>
<x-import component-from-global-scope="NS.BarChart" data="{{noteData}}" format="currency" label-heading="Month" bands="{{strayBands}}" markers="{{strayMarkers}}" title="Notes the data does not have"></x-import>`,
      vals: {
        noteData: months.map((label, i) => ({ label, value: revenue[i] })),
        noteBands: [{ from: "Mar", to: "Apr", label: "Outage" }],
        noteMarkers: [{ at: "Jan", label: "Launch" }, { at: "Jun", label: "Price rise", value: 18240 }],
        strayBands: [{ from: "Dec", label: "Nowhere" }, { from: "Feb", to: "Nope", label: "Half" }, { from: "Jan", label: "" }],
        strayMarkers: [{ at: "Never", label: "Missing" }, { at: "Feb", label: "Odd", value: "abc" }],
      },
    },
    {
      id: "crowded",
      title: "Five events on six months, at 720px and at 390px",
      layout: "block",
      markup: `<div style="width: 720px;"><x-import component-from-global-scope="NS.BarChart" data="{{noteData}}" format="currency" label-heading="Month" markers="{{crowdedMarkers}}" title="Events, wide" data-crowded=""></x-import></div>
<div style="width: 390px; margin-top: 24px;"><x-import component-from-global-scope="NS.BarChart" data="{{noteData}}" format="currency" label-heading="Month" markers="{{crowdedMarkers}}" title="Events, narrow" data-crowded=""></x-import></div>`,
      vals: { crowdedMarkers: [{ at: "Jan", label: "Price rise announced" }, { at: "Feb", label: "New competitor opens" }, { at: "Mar", label: "Supplier strike" }, { at: "Apr", label: "Stock shortage" }, { at: "May", label: "Campaign launch" }] },
    },
    {
      id: "combo",
      title: "Bars with a line over them, the line on a second axis",
      layout: "block",
      markup: `<x-import component-from-global-scope="NS.ChartFigure" title="Revenue and margin by month" summary="Margin held near a third while revenue grew.">
<x-import component-from-global-scope="NS.BarChart" data="{{comboData}}" series="{{comboSeries}}" format="currency" label-heading="Month"></x-import>
</x-import>`,
      vals: {
        comboData: months.map((label, i) => ({ label, values: { revenue: revenue[i], margin: [31, 29.5, 33, 35.5, 34, 36][i] } })),
        comboSeries: [
          { key: "revenue", label: "Revenue" },
          { key: "margin", label: "Margin", kind: "line", axis: "right", format: "percent" },
        ],
      },
    },
    {
      id: "money",
      title: "Which dollar: costs in US$ and revenue in A$",
      layout: "block",
      markup: `<x-import component-from-global-scope="NS.BarChart" data="{{costUsd}}" format="currency" currency="USD" currency-display="regional" label-heading="Month" title="Costs in US dollars"></x-import>
<x-import component-from-global-scope="NS.BarChart" data="{{costUsd}}" format="currency" currency-display="regional" label-heading="Month" title="Revenue in Australian dollars"></x-import>`,
      vals: { costUsd: months.map((label, i) => ({ label, value: [3100, 4200.5, 3900, 5100, 4800, 6150][i] })) },
    },
    {
      id: "choose",
      title: "Bars that can be chosen, and a chart that cannot",
      layout: "block",
      markup: `<div style="display: flex; flex-direction: column; gap: 12px;">
<x-import component-from-global-scope="NS.ChartFigure" title="Jobs by month, choosable" summary="Choose a month to open its jobs.">
<x-import component-from-global-scope="NS.BarChart" data="{{pickJobs}}" series="{{pickSeries}}" label-heading="Month" on-bar-activate="{{choose}}"></x-import>
</x-import>
<p data-chosen-out="" class="type-meta text-text-muted">{{chosenLine}}</p>
<x-import component-from-global-scope="NS.ChartFigure" title="Jobs by month, plain" summary="Nothing to choose.">
<x-import component-from-global-scope="NS.BarChart" data="{{pickJobs}}" series="{{pickSeries}}" label-heading="Month"></x-import>
</x-import>
</div>`,
      vals: {
        pickJobs: months.map((label, i) => ({ label, values: { north: [42, 38, 51, 47, 58, 61][i], harbour: [35, 33, 40, null, 44, 49][i] } })),
        pickSeries: [
          { key: "north", label: "[Northside]" },
          { key: "harbour", label: "[Harbour]" },
        ],
      },
    },
    {
      id: "arrival",
      title: "An error that arrives while you are here",
      layout: "block",
      markup: `<div style="display: flex; flex-direction: column; gap: 12px;">
<div><x-import component-from-global-scope="NS.Button" on-click="{{nextPhase}}">Change state</x-import></div>
<x-import component-from-global-scope="NS.ChartFigure" title="Quotes sent per month" summary="Quotes, January to June.">
<x-import component-from-global-scope="NS.BarChart" data="{{quotes}}" state="{{livePhase}}" height="{{h160}}" error="[Quoting system] stopped responding." on-retry="{{retry}}"></x-import>
</x-import>
</div>`,
    },
    {
      id: "axis-ends",
      title: "Fourteen months in a narrow chart: the first and last labels stay, the ones between thin",
      layout: "block",
      markup: `<div style="width: 300px;"><x-import component-from-global-scope="NS.BarChart" data="{{investor}}" label-heading="Month" title="Investor chart, narrow" data-axis-ends=""></x-import></div>
<div style="width: 720px; margin-top: 24px;"><x-import component-from-global-scope="NS.BarChart" data="{{investor}}" label-heading="Month" title="Investor chart, wide" data-axis-ends=""></x-import></div>`,
      vals: { investor: ["Sep-26", "Oct-26", "Nov-26", "Dec-26", "Jan-27", "Feb-27", "Mar-27", "Apr-27", "May-27", "Jun-27", "Jul-27", "Aug-27", "Sep-27", "Oct-27"].map((label, i) => ({ label, value: 100 + i * 12 })) },
    },
  ],
  checks: [
    {
      name: "The x axis keeps its first and last labels at any width and thins the ones between, never overlapping",
      example: "axis-ends",
      async run({ scope, expect }) {
        for (const [i, wide] of [[0, false], [1, true]]) {
          const chart = scope.locator('[data-slot="bar-chart"][data-axis-ends]').nth(i)
          const labels = await chart.locator('svg [data-slot="chart-axis-label"]:not([data-axis])').evaluateAll((els) =>
            els.filter((e) => /^[A-Z][a-z]{2}-\d\d$/.test(e.textContent.trim())).map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent.trim(), x: r.x, r: r.right } })
          )
          const texts = labels.map((l) => l.t)
          expect.equal(texts[0], "Sep-26", `${wide ? "wide" : "narrow"}: the first label stays`)
          expect.equal(texts[texts.length - 1], "Oct-27", `${wide ? "wide" : "narrow"}: the last label stays, not the one before it`)
          for (let j = 1; j < labels.length; j++) expect(labels[j].x >= labels[j - 1].r + 4, `${labels[j - 1].t} and ${labels[j].t} do not touch`)
          if (!wide) expect(texts.length < 14 && texts.length >= 2, `the narrow chart thins the labels between (${texts.join(" ")})`)
        }
      },
    },
    {
      name: "A chart in another currency writes it the same on its axis, tooltip, announcement and table: A$ and US$ when asked, and the product's own when not",
      example: "money",
      async run({ page, scope, expect }) {
        const [usd, aud] = await scope.locator('[data-slot="bar-chart"]').all()
        for (const [chart, prefix, other] of [[usd, "US$", "A$"], [aud, "A$", "US$"]]) {
          const ticks = (await chart.locator('[data-slot="chart-axis-label"]:not([data-axis="right"])').allTextContents()).filter((t) => /\d/.test(t) && !/^[A-Z][a-z]{2}$/.test(t))
          expect(ticks.length >= 3 && ticks.every((t) => t.startsWith(prefix)), `${prefix}: every axis tick (${ticks.join(" ")})`)
          await chart.locator('[data-slot="chart-plot"]').focus()
          await page.keyboard.press("ArrowRight")
          const said = await chart.locator('[data-slot="chart-live"]').textContent()
          expect(said.includes(`${prefix}3,100`) && !said.includes(other), `${prefix}: the announcement (${said})`)
          const tip = (await chart.locator('[data-slot="chart-tooltip"]').innerText()).replace(/\s+/g, " ")
          expect(tip.includes(`${prefix}3,100`), `${prefix}: the tooltip (${tip})`)
          const cells = (await c.table(chart)).slice(1).map((r) => r[1])
          expect(cells.every((t) => t.startsWith(prefix)), `${prefix}: every table cell (${cells.join(" ")})`)
        }
      },
    },
    {
      name: "A band is shaded over the categories it names, edged and written above the plot, and a marker is a line and a diamond with its words: neither rests on colour",
      example: "notes",
      async run({ page, scope, expect }) {
        const chart = scope.locator('[data-slot="bar-chart"]').first()
        const band = chart.locator('[data-slot="chart-band"]')
        expect.equal(await band.count(), 1, "one band")
        expect.equal((await band.locator('[data-slot="chart-note-label"]').textContent()).trim(), "Outage", "its words are on the chart")
        const [mar, apr] = await Promise.all(["2", "3"].map((i) => chart.locator(`[data-slot="chart-bar"][data-index="${i}"]`).boundingBox()))
        const fill = await chart.locator('[data-slot="chart-band-fill"]').boundingBox()
        // The band takes the whole band of each category it names: from the left of March's slot to the right of April's.
        expect(fill.x <= mar.x - 1 && fill.x + fill.width >= apr.x + apr.width + 1, `the shading covers March and April (${fill.x}..${fill.x + fill.width} over ${mar.x}..${apr.x + apr.width})`)
        expect((await chart.locator('[data-slot="chart-band"] line').count()) === 2, "a dashed edge at each end")
        expect((await chart.locator('[data-slot="chart-band"] line').first().getAttribute("stroke-dasharray")) === "3 3", "dashed")
        const events = chart.locator('[data-slot="chart-event"]')
        expect.equal((await events.locator('[data-slot="chart-note-label"]').allTextContents()).map((t) => t.trim()).join("|"), "Launch|Price rise", "each marker names itself")
        expect.equal(await chart.locator('[data-slot="chart-event-point"]').count(), 1, "a marker with a value marks the point")
        // The words and the numbers: announced, and in the hidden table's Note column.
        const plot = chart.locator('[data-slot="chart-plot"]')
        await plot.focus()
        await page.keyboard.press("ArrowRight")
        await page.keyboard.press("ArrowRight")
        await page.keyboard.press("ArrowRight")
        expect.equal(await chart.locator('[data-slot="chart-live"]').textContent(), `Mar: ${c.formatNumber(13150, "currency")}. 3 of 6. Outage.`, "the announcement carries the band")
        const rows = await c.table(chart)
        expect.equal(rows[0].join("|"), "Month|Revenue by month, with notes|Note", "the table has a Note column")
        expect.equal(rows.slice(1).map((r) => r[2]).join("|"), "Launch||Outage|Outage||Price rise", "and names the bands and markers on their rows")
      },
    },
    {
      name: "Events close together are spread over lanes and never draw over each other; one that still cannot fit is cut, whole on hover and in the table",
      example: "crowded",
      async run({ scope, expect }) {
        for (const chart of await scope.locator('[data-slot="bar-chart"][data-crowded]').all()) {
          const box = await chart.boundingBox()
          const marks = await chart.locator('[data-slot="chart-event"]').evaluateAll((els) =>
            els.map((g) => {
              const t = g.querySelector('[data-slot="chart-note-label"]')
              const r = t ? t.getBoundingClientRect() : null
              return { label: g.getAttribute("data-label"), shown: t ? t.textContent.replace(t.querySelector("title")?.textContent ?? "", "").trim() : "", title: (t ?? g).querySelector("title")?.textContent ?? "", box: r && { x: r.x, r: r.right, y: r.y, b: r.bottom } }
            })
          )
          expect.equal(marks.length, 5, "every event is drawn")
          const drawn = marks.filter((m) => m.box)
          for (const m of drawn) expect(m.box.x >= box.x - 1 && m.box.r <= box.x + box.width + 1, `${m.label} stays inside the chart`)
          for (let i = 0; i < drawn.length; i++) for (let j = i + 1; j < drawn.length; j++) {
            const a = drawn[i].box, b = drawn[j].box
            expect(!(a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b), `${drawn[i].label} and ${drawn[j].label} do not draw over each other`)
          }
          for (const m of marks) expect(m.shown === m.label || m.title === m.label, `${m.label}: whole on the chart, or whole on hover (${m.shown} | ${m.title})`)
          const rows = await c.table(chart)
          expect.equal(rows.slice(1).map((r) => r[2]).filter(Boolean).join("|"), "Price rise announced|New competitor opens|Supplier strike|Stock shortage|Campaign launch", "and every label is whole in the table")
        }
      },
    },
    {
      name: "In forced colours a band keeps its dashed edges and its words and a marker its line, with no tint to lean on",
      example: "notes",
      forcedColors: true,
      async run({ scope, expect }) {
        const chart = scope.locator('[data-slot="bar-chart"]').first()
        const edge = await chart.locator('[data-slot="chart-band"] line').first().evaluate((el) => getComputedStyle(el).stroke)
        expect(edge !== "none" && edge !== "rgba(0, 0, 0, 0)", `the band edge is drawn (${edge})`)
        expect.equal(await chart.locator('[data-slot="chart-band-fill"]').evaluate((el) => getComputedStyle(el).fill), "none", "the tint goes")
        expect(await chart.locator('[data-slot="chart-band"] [data-slot="chart-note-label"]').isVisible(), "the words stay")
        expect(await chart.locator('[data-slot="chart-event"] line').first().evaluate((el) => getComputedStyle(el).stroke !== "none"), "the marker's line stays")
      },
    },
    {
      name: "At 390px every note's words sit inside the chart and clear of each other, and notes the data does not have draw nothing, with no NaN",
      example: "notes",
      async run({ scope, expect }) {
        const narrow = scope.locator('[data-slot="bar-chart"][data-narrow]')
        const box = await narrow.boundingBox()
        const labels = await narrow.locator('[data-slot="chart-note-label"]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent, x: r.x, r: r.right, y: r.y, b: r.bottom } }))
        expect(labels.length >= 3, `all three notes have words (${labels.map((l) => l.t).join(", ")})`)
        for (const l of labels) expect(l.x >= box.x - 1 && l.r <= box.x + box.width + 1, `${l.t} is inside the chart`)
        for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
          const a = labels[i], b = labels[j]
          expect(!(a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b), `${a.t} and ${b.t} do not overlap`)
        }
        const stray = scope.locator('[data-slot="bar-chart"]').nth(2)
        expect.equal(await stray.locator('[data-slot="chart-band"]').count(), 0, "a band on labels the data lacks, or with no words, is not drawn")
        expect.equal(await stray.locator('[data-slot="chart-event"]').count(), 1, "a marker on a real label with a bad value still marks it")
        expect.equal(await stray.locator('[data-slot="chart-event-point"]').count(), 0, "without a point for a value that is not a number")
        expect(!(await stray.locator("svg").first().innerHTML()).includes("NaN"), "and no NaN reaches the drawing")
      },
    },
    {
      name: "Bars with a line on a second axis: told apart by more than colour, the right axis named and formatted for its series, every value exact in the tooltip and the table",
      example: "combo",
      async run({ page, scope, expect }) {
        const chart = scope.locator('[data-slot="bar-chart"]')
        const legend = chart.locator('[data-slot="chart-legend"] li')
        expect.equal((await legend.allTextContents()).map((t) => t.trim()).join("|"), "Revenue|Margin (right axis)", "the legend names the axis")
        expect.equal(await legend.nth(0).locator("svg rect").count(), 1, "a bar's swatch is a square")
        expect.equal(await legend.nth(1).locator("svg line").count(), 1, "a line's swatch is a stroke")
        const right = await chart.locator('[data-slot="chart-axis-label"][data-axis="right"]').allTextContents()
        expect(right.length >= 3 && right.every((t) => t.includes("%")), `the right axis reads in the line's own style (${right.join(" ")})`)
        const left = await chart.locator('[data-slot="chart-axis-label"]:not([data-axis="right"])').first().textContent()
        expect(left.includes("$") || /\d/.test(left), "the left axis keeps the bars' own")
        // The line sits over the categories' centres, drawn from the right scale: its first point is lower than its last (29.5 up to 36).
        const dots = await chart.locator('[data-slot="chart-series"][data-axis="right"] [data-slot="chart-dot"]').evaluateAll((els) => els.map((e) => [Number(e.getAttribute("cx")), Number(e.getAttribute("cy"))]))
        expect.equal(dots.length, 6, "a point for each month")
        const centres = await chart.locator('[data-slot="chart-bar"]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return r.x + r.width / 2 }))
        const box = await chart.locator("svg").first().boundingBox()
        dots.forEach(([cx], i) => expect(Math.abs(cx + box.x - centres[i]) < 2, `point ${i + 1} is over its bar`))
        expect(dots[5][1] < dots[0][1], "36% is higher than 31% on the right scale")
        const plot = chart.locator('[data-slot="chart-plot"]')
        await plot.focus()
        await page.keyboard.press("End")
        const said = await chart.locator('[data-slot="chart-live"]').textContent()
        expect(said.includes(c.formatNumber(18240, "currency")) && said.includes(c.formatNumber(36, "percent")), `the announcement gives each in its own style (${said})`)
        const rows = await c.table(chart)
        expect.equal(rows[0].join("|"), "Month|Revenue|Margin (right axis)", "the table names the axis")
        expect.equal(rows[6].join("|"), `Jun|${c.formatNumber(18240, "currency")}|${c.formatNumber(36, "percent")}`, "and every value is exact in its own style")
      },
    },
    {
      name: "With onBarActivate, Enter or Space chooses the bar the arrow keys are on, a click chooses the bar it lands on, and the chart says so; without it nothing is pressable",
      example: "choose",
      async run({ page, scope, expect }) {
        const [choosable, plain] = await scope.locator('[data-slot="chart-plot"]').all()
        const out = () => scope.locator("[data-chosen-out]").textContent()
        await choosable.focus()
        await page.keyboard.press("Enter")
        expect.equal(await out(), "Chosen: nothing yet", "Enter before a bar is on does nothing")
        await page.keyboard.press("ArrowRight")
        await page.keyboard.press("ArrowRight")
        await page.keyboard.press("Enter")
        expect.equal(await out(), "Chosen: Feb / any / null / north,harbour", "Enter chooses the bar the arrow keys are on: a whole category, with every series' value")
        await page.keyboard.press("ArrowRight")
        await page.keyboard.press("Space")
        expect.equal(await out(), "Chosen: Mar / any / null / north,harbour", "Space does too")
        expect.equal(await choosable.evaluate((el) => document.activeElement === el), true, "focus stays on the plot: one tab stop, however many bars")
        const hint = await choosable.evaluate((el) => document.getElementById(el.getAttribute("aria-describedby").split(" ").pop())?.textContent ?? "")
        expect(hint.includes("Press Enter or Space to choose one."), `the description says Enter chooses (${hint})`)
        const bar = scope.locator('[data-slot="chart-bar"][data-series="harbour"][data-index="0"]').first()
        await bar.click()
        expect.equal(await out(), "Chosen: Jan / harbour / 35 / north,harbour", "a click chooses that bar, with its series and value")
        // The plain chart: Enter does nothing, nothing says it can, and the pointer is not a hand.
        await plain.focus()
        await page.keyboard.press("ArrowRight")
        await page.keyboard.press("Enter")
        expect.equal(await out(), "Chosen: Jan / harbour / 35 / north,harbour", "a chart without onBarActivate chooses nothing")
        expect.equal(await plain.evaluate((el) => getComputedStyle(el).cursor), "auto", "and does not look pressable")
        expect.equal(await choosable.evaluate((el) => getComputedStyle(el).cursor), "pointer", "the choosable one does")
        const plainHint = await plain.evaluate((el) => (el.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent ?? "").join(" "))
        expect(!plainHint.includes("Press Enter"), "without the prop the description does not mention Enter")
      },
    },
    {
      name: "An error already there on arrival is quiet, and one that arrives while the person is there is announced",
      example: "arrival",
      async run({ scope, expect }) {
        const change = scope.getByRole("button", { name: "Change state" })
        expect.equal(await scope.getByRole("alert").count(), 0, "loaded in error: not announced")
        await change.click()
        await scope.getByRole("application").waitFor({ timeout: 3000 })
        await change.click()
        const alert = scope.getByRole("alert")
        await alert.waitFor({ timeout: 3000 }).catch(() => {})
        expect.equal(await alert.count(), 1, "failed again while the person was there: announced")
        expect.equal(await alert.innerText(), "[Quoting system] stopped responding.", "the alert says which system failed")
      },
    },
    {
      name: "Left and Right step through the bars and announce each one, and Home and End jump to the ends",
      example: "single",
      async run({ page, scope, expect }) {
        const plot = scope.getByRole("application", { name: "Revenue by month" })
        await plot.focus()
        expect.equal(await scope.locator('[data-slot="chart-live"]').getAttribute("aria-live"), "polite", "the live region is polite")
        expect.equal(await c.said(scope), "", "nothing is announced on arrival")
        await page.keyboard.press("ArrowRight")
        expect.equal(await c.said(scope), `Jan: ${money(12400.5)}. 1 of 6.`, "Right from rest goes to the first bar")
        await page.keyboard.press("ArrowRight")
        expect.equal(await c.said(scope), `Feb: ${money(9800)}. 2 of 6.`, "Right steps on")
        await page.keyboard.press("End")
        expect.equal(await c.said(scope), `Jun: ${money(18240)}. 6 of 6.`, "End goes to the last bar")
        await page.keyboard.press("ArrowRight")
        expect.equal(await c.said(scope), `Jun: ${money(18240)}. 6 of 6.`, "Right stops at the last bar")
        await page.keyboard.press("Home")
        await page.keyboard.press("ArrowLeft")
        expect.equal(await c.said(scope), `Jan: ${money(12400.5)}. 1 of 6.`, "Home, then Left stops at the first bar")
        expect(await plot.evaluate((el) => document.activeElement === el), "focus stays on the plot")
      },
    },
    {
      name: "The focused bar shows its tooltip inside the plot, and Escape hides it",
      example: "single",
      async run({ page, scope, expect }) {
        const plot = scope.locator('[data-slot="chart-plot"]')
        await plot.focus()
        const inside = async () => {
          const tip = await scope.locator('[data-slot="chart-tooltip"]').boundingBox()
          const box = await plot.boundingBox()
          return tip.x >= box.x - 0.5 && tip.x + tip.width <= box.x + box.width + 0.5 && tip.y >= box.y - 0.5
        }
        await page.keyboard.press("ArrowRight")
        expect.equal((await scope.locator('[data-slot="chart-tooltip"]').innerText()).replace(/\s+/g, " "), `Jan ${money(12400.5)}`, "the tooltip shows the period and the exact value")
        expect(await inside(), "the first bar's tooltip stays inside the plot")
        await page.keyboard.press("End")
        expect(await inside(), "the last bar's tooltip flips to stay inside the plot")
        await page.keyboard.press("Escape")
        expect.equal(await scope.locator('[data-slot="chart-tooltip"]').count(), 0, "Escape hides the tooltip")
        expect(await plot.evaluate((el) => document.activeElement === el), "focus stays on the plot")
      },
    },
    {
      name: "Hovering a stack shows every series at that bar, and the total",
      example: "stacked",
      async run({ scope, expect }) {
        const plot = scope.locator('[data-slot="chart-plot"]')
        const box = await plot.boundingBox()
        await plot.hover({ position: { x: box.width * 0.62, y: box.height / 2 } })
        const tip = scope.locator('[data-slot="chart-tooltip"]')
        // Pointer updates render a moment later than key presses: wait for the tooltip, then read it.
        await tip.waitFor({ timeout: 3000 })
        expect.equal(await tip.locator("li").count(), 3, "a row for each series")
        expect((await tip.innerText()).includes("Total"), "a stack's tooltip carries its total")
        expect.equal(await c.said(scope), "", "the pointer announces nothing")
      },
    },
    {
      name: "The hidden table carries every number exactly, cents included",
      example: "single",
      async run({ scope, expect }) {
        const rows = await c.table(scope)
        expect.equal(rows[0].join("|"), "Month|Revenue by month", "the header row: the label heading, then the series")
        expect.equal(JSON.stringify(rows.slice(1)), JSON.stringify(months.map((m, i) => [m, money(revenue[i])])), "every value, exact")
        expect(rows[1][1].includes("12,400.50"), `cents are kept: ${rows[1][1]}`)
      },
    },
    {
      name: "A stack's table adds the total, and its series are named beside the last bar",
      example: "stacked",
      async run({ scope, expect }) {
        const rows = await c.table(scope)
        expect.equal(rows[0].join("|"), "Month|Online|Phone|Walk-in|Total", "a column per series, then the total")
        expect.equal(rows[6].join("|"), "Jun|205|80|36|321", "June, exact")
        const labels = scope.locator('[data-slot="chart-direct-label"]')
        expect.equal((await labels.allTextContents()).join("|"), "Online|Phone|Walk-in", "two to four stacked series are named")
        const lastBar = await scope.locator('[data-slot="chart-bar"][data-index="5"]').first().boundingBox()
        for (const box of await Promise.all((await labels.all()).map((l) => l.boundingBox()))) expect(box.x > lastBar.x + lastBar.width, "each name sits beside the last bar")
      },
    },
    {
      name: "A missing value is never drawn as zero, and a real zero is a flat mark on the baseline",
      example: "zero",
      async run({ page, scope, expect }) {
        expect.equal(await scope.locator('[data-slot="chart-bar"][data-index="4"]').count(), 0, "the missing week has no mark")
        const zero = await scope.locator('[data-slot="chart-bar"][data-index="2"]').boundingBox()
        expect(zero && zero.height <= 2.5 && zero.height > 0, "the real zero is a flat mark")
        const rows = await c.table(scope)
        expect.equal(rows[3][1], "0", "the table prints a real zero as 0")
        expect.equal(rows[5][1], "No data", "the table says the missing week has no data")
        await scope.locator('[data-slot="chart-plot"]').focus()
        for (const key of ["Home", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight"]) await page.keyboard.press(key)
        expect.equal(await c.said(scope), "W5: No data. 5 of 8.", "the missing week is announced as no data")
      },
    },
    {
      name: "A missing bar in a group is skipped, and the target is a grey dashed marker",
      example: "grouped",
      async run({ page, scope, expect }) {
        expect.equal(await scope.locator('[data-slot="chart-bar"][data-series="harbour"][data-index="3"]').count(), 0, "no bar for the missing month")
        expect.equal(await scope.locator('[data-slot="chart-bar"][data-series="north"][data-index="3"]').count(), 1, "its neighbour still draws")
        expect.equal((await c.table(scope))[4].join("|"), "Apr|47|No data|50", "the table says No data")
        const marker = scope.locator('[data-slot="chart-compare"]').first()
        expect((await marker.evaluate((el) => getComputedStyle(el).strokeDasharray)) !== "none", "the target is dashed")
        expect.equal(await c.paint(marker, "stroke"), await c.colour(page, "--chart-compare"), "the target is in chart-compare")
      },
    },
    {
      name: "Negative values hang below a zero line darker than the grid",
      example: "negative",
      async run({ page, scope, expect }) {
        const zeroLine = scope.locator('[data-slot="chart-zero"]')
        const z = await zeroLine.boundingBox()
        for (const i of [2, 3]) {
          const bar = await scope.locator(`[data-slot="chart-bar"][data-index="${i}"]`).boundingBox()
          expect(Math.abs(bar.y - (z.y + z.height / 2)) <= 1.5 && bar.height > 10, `month ${i + 1} hangs from the zero line`)
        }
        const up = await scope.locator('[data-slot="chart-bar"][data-index="0"]').boundingBox()
        expect(Math.abs(up.y + up.height - (z.y + z.height / 2)) <= 1.5, "a positive bar stands on the zero line")
        expect.equal(await c.paint(zeroLine, "stroke"), await c.colour(page, "--line-strong"), "the zero line is line-strong")
        expect.equal(await c.paint(scope.locator('[data-slot="chart-grid"]').first(), "stroke"), await c.colour(page, "--chart-grid"), "the grid is chart-grid")
      },
    },
    {
      name: "Axis and label text hold 4.5:1 against what is behind it, in both themes",
      themes: ["light", "dark"],
      async run({ page, expect }) {
        const ratios = await c.contrast(page.locator('[data-slot="chart-axis-label"], [data-slot="chart-direct-label"], [data-slot="chart-legend"] li'))
        expect.atLeast(ratios.length, 40, "chart text measured")
        for (const r of ratios) expect.atLeast(r.ratio, 4.5, `"${r.text}"`)
      },
    },
    {
      name: "Category labels thin out in a narrow container and never overlap",
      example: "narrow",
      async run({ scope, expect }) {
        const boxes = (await Promise.all((await scope.locator('text[data-slot="chart-axis-label"][text-anchor]').all()).map((l) => l.boundingBox())))
          .filter((b) => b.y > 0)
        const below = boxes.filter((b) => b.y === Math.max(...boxes.map((x) => x.y))).sort((a, b) => a.x - b.x)
        expect(below.length < 14 && below.length >= 3, `some labels give way: ${below.length} of 14 shown`)
        for (let k = 1; k < below.length; k++) expect(below[k].x >= below[k - 1].x + below[k - 1].width + 4, "neighbouring labels keep apart")
        const svg = await scope.locator('[data-slot="bar-chart"] svg').first().boundingBox()
        const frame = await scope.locator('[data-slot="chart-figure"]').boundingBox()
        expect(svg.x + svg.width <= frame.x + frame.width, "nothing spills out of the figure")
      },
    },
    {
      name: "On its own, the chart is named by its title and described by its summary",
      example: "bare",
      async run({ scope, expect }) {
        const plot = scope.getByRole("application", { name: "Quotes sent per month" })
        expect.equal(await plot.count(), 1, "named by its title")
        const description = await plot.evaluate((el) => el.getAttribute("aria-describedby").split(" ").map((id) => document.getElementById(id)?.textContent).join(" "))
        expect(description.startsWith("Quotes have held steady at about [40] a month."), `described by its summary: ${description}`)
        expect.equal(await scope.locator('[data-slot="chart-table"] caption').textContent(), "Quotes sent per month", "the title is the table's caption")
      },
    },
    {
      name: "Loading, empty and error render in the chart's place",
      example: "states",
      async run({ scope, expect }) {
        const loading = scope.locator('[data-slot="chart-status"][data-state="loading"]')
        expect.equal(await loading.locator('[data-slot="skeleton"]').count(), 7, "loading is skeleton bars where the bars will be")
        expect.equal(Math.round((await loading.boundingBox()).height), 160, "the skeleton is the chart's height")
        expect.equal(await loading.locator(".sr-only").textContent(), "Loading Revenue by month", "loading is said once to screen readers")
        expect.equal(await scope.locator('[data-slot="chart-status"][data-state="empty"]').innerText(), "No invoices in this period.", "empty shows its message by itself")
        const error = scope.locator('[data-slot="chart-status"][data-state="error"]')
        expect((await error.innerText()).includes("[Accounting system] is not responding."), "error names the system")
        await error.getByRole("button", { name: "Try again" }).click()
        expect.equal(await error.getByRole("alert").count(), 0, "an error already there on arrival is not announced")
        expect.equal(await scope.getByRole("application").count(), 0, "no plot is drawn in any of the three")
      },
    },
    {
      name: "Under reduced motion the loading skeleton holds still",
      example: "states",
      reducedMotion: true,
      async run({ scope, expect }) {
        const name = await scope.locator('[data-slot="skeleton"]').first().evaluate((el) => getComputedStyle(el).animationName)
        expect.equal(name, "none", "no pulse")
      },
    },
    {
      name: "In forced colours the bars keep their colours, and text and gridlines take the system's",
      example: "single",
      forcedColors: true,
      async run({ page, scope, expect }) {
        expect.equal(await c.paint(scope.locator('[data-slot="chart-bar"]').first(), "fill"), await c.colour(page, "--series-1"), "a bar keeps series-1")
        expect.equal(await c.paint(scope.locator('[data-slot="chart-axis-label"]').first(), "fill"), await c.colour(page, "CanvasText"), "axis text is CanvasText")
        expect.equal(await c.paint(scope.locator('[data-slot="chart-grid"]').first(), "stroke"), await c.colour(page, "GrayText"), "gridlines are GrayText")
      },
    },
    {
      name: "In forced colours a comparison marker takes the system's text colour, so it stands clear of the gridlines",
      example: "grouped",
      forcedColors: true,
      async run({ page, scope, expect }) {
        expect.equal(await c.paint(scope.locator('[data-slot="chart-compare"]').first(), "stroke"), await c.colour(page, "CanvasText"), "the target is CanvasText")
      },
    },
    {
      name: "A tap shows the tooltip on a touch screen, and lifting the finger leaves it there",
      example: "single",
      touch: true,
      async run({ page, scope, expect }) {
        const plot = scope.locator('[data-slot="chart-plot"]')
        const box = await plot.boundingBox()
        await plot.tap({ position: { x: box.width * 0.5, y: box.height * 0.6 } })
        const tip = scope.locator('[data-slot="chart-tooltip"]')
        await tip.waitFor({ timeout: 3000 }).catch(() => {})
        expect.equal(await tip.count(), 1, "the tapped bar's tooltip shows")
        // A lifted finger leaves the element: React hears it as pointerout with nowhere to go. Pointer
        // updates render a moment later, so give a wrong one time to land before saying it stayed.
        await plot.dispatchEvent("pointerout", { pointerType: "touch" })
        await page.waitForTimeout(200)
        expect.equal(await tip.count(), 1, "the tooltip stays when the finger lifts")
        await plot.dispatchEvent("pointerout", { pointerType: "mouse" })
        await tip.waitFor({ state: "detached", timeout: 3000 }).catch(() => {})
        expect.equal(await tip.count(), 0, "a mouse leaving hides it")
      },
    },
    {
      name: "Keyboard focus on the plot shows the system's outline",
      example: "single",
      async run({ page, scope, expect }) {
        await page.keyboard.press("Tab")
        const plot = scope.locator('[data-slot="chart-plot"]')
        expect(await plot.evaluate((el) => document.activeElement === el), "Tab reaches the plot")
        expect.equal(await plot.evaluate((el) => getComputedStyle(el).outlineStyle), "solid", "the outline shows")
      },
    },
  ],
}
