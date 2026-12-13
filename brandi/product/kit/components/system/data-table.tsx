"use client"

import * as React from "react"

import { Checkbox as CheckboxBox } from "@/components/ui/checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { columnDigits, formatNumber, NUMBER_STYLES, type NumberStyle } from "@/lib/format"
import type { IconName } from "@/lib/icons"
import { useLink } from "@/lib/link"
import { cn } from "@/lib/utils"

import type { FeedbackAction } from "./alert"
import { Avatar } from "./avatar"
import { Badge, type BadgeTone } from "./badge"
import { cardNesting } from "./card"
import { Checkbox } from "./checkbox"
import { Delta, type DeltaGoodWhen } from "./delta"
import { EditableCell, type EditableCellSave } from "./editable-cell"
import { Icon } from "./icon"
import { List, stateView } from "./list"
import { ListRow, type ListRowBadge } from "./list-row"
import { Progress } from "./progress"
import { Skeleton } from "./skeleton"
import { Tag, type TagColor } from "./tag"
import { Toolbar } from "./toolbar"
import { Menu, type MenuEntry } from "./menu"

/** The words a drawn cell reads as, for a row that is itself a link or button and so cannot hold another link: the same formatted text, minus the markup. */
function plainText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return ""
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(plainText).join("")
  if (React.isValidElement(node)) {
    const props = node.props as { children?: React.ReactNode; className?: string }
    // Words kept for screen readers alone are not part of what is read on the line.
    return /(^|\s)sr-only(\s|$)/.test(props.className ?? "") ? "" : plainText(props.children)
  }
  return ""
}

/** A row is plain data, as an API returns it. */
export type DataTableRow = Record<string, unknown>

export type DataTableColumnType =
  | "text"
  | "strong"
  | "stack"
  | "person"
  | "badge"
  | "tags"
  | NumberStyle
  | "delta"
  | "progress"
  | "actions"

/** An action in a row's menu. It gets the row it was chosen for. */
export interface DataTableMenuAction {
  label: string
  icon?: IconName
  description?: string
  shortcut?: string
  /** Destructive: last, after a separator, in danger text. */
  danger?: boolean
  disabled?: boolean
  checked?: boolean
  onSelect?: (row: DataTableRow) => void
}

export type DataTableMenuEntry = DataTableMenuAction | "separator" | { group: string }

export interface DataTableColumn {
  /** The field in each row. */
  key: string
  /** A short head, in sentence case: it shows in capitals. */
  label: string
  /** How the value reads. Every number style is right-aligned, through the formatter, in tabular figures. */
  type?: DataTableColumnType
  sortable?: boolean
  /** Numbers and deltas sit at the end, everything else at the start. */
  align?: "start" | "end"
  /** px, or any CSS length. */
  width?: number | string
  /** Lets long text wrap. */
  wrap?: boolean
  /** Caps the column; text wraps inside the cap rather than being cut. */
  maxWidth?: number | string
  /** What a missing value says. "Not set" by default. */
  empty?: string
  /** The actions column's menu: entries, or a function of the row. */
  items?: DataTableMenuEntry[] | ((row: DataTableRow) => DataTableMenuEntry[])
  /** Draws the cell. Plain data is the default; use this for what no type covers. */
  render?: (row: DataTableRow) => React.ReactNode
  /**
   * Where the column goes when the table becomes a list under 640px: the meta line (the default), the
   * meta line with its name in front ("labelled": Net $73,368.09, so two figures can share the line),
   * the badge line, the row's end as its one primary action ("action": a column whose cell is a Button,
   * shown beside the row's menu instead of disappearing into it), or nowhere.
   */
  phone?: "meta" | "labelled" | "badge" | "action" | "hidden"
  /** A delta's number style (percent by default, points for a rate), or a progress figure's. */
  format?: NumberStyle
  /** A number, currency or percent column that always reads to this many decimals, whatever the rows hold: 2 on a cost column reads $50.00 even when every row is whole. The number stays a number, so it sorts as one. Beats `fixed`. 0 to 6. */
  decimals?: number
  /** A number, currency or percent column: every row carries the same decimals, the most any row needs, so the points line up. Default false: each figure is written on its own, cents only when there are cents. */
  fixed?: boolean
  /** A delta's better direction. */
  goodWhen?: DeltaGoodWhen
  /** A progress column's end. 100 by default. */
  max?: number
  /** Edits in place with EditableCell; DataTable's onCellSave saves it. The naming column never is. */
  editable?: boolean
  /** Checks an edit before it saves: return what is wrong and how to fix it. */
  validate?: (value: string, row: DataTableRow) => string | null | undefined
}

export interface DataTableSort {
  key: string
  direction: "ascending" | "descending"
}

/** An action for the selected rows. It gets the keys of the selected rows on screen, and only those. */
export interface DataTableBulkAction {
  label: string
  icon?: IconName
  variant?: "secondary" | "primary" | "danger"
  disabled?: boolean
  onSelect?: (keys: string[]) => void
}

/** An empty or error state as data, so a board can pass it. */
export interface DataTableStateText {
  title: React.ReactNode
  description?: React.ReactNode
  actions?: FeedbackAction[]
}

export interface DataTableToolbar {
  /** Names the toolbar for screen readers ("[Invoice] filters"). */
  label: string
  /** What the selected rows can have done to them. Selecting rows swaps the filters for these and the count. */
  bulkActions?: DataTableBulkAction[]
  /** Search, filter chips, a Spacer, then view controls. */
  children?: React.ReactNode
  /**
   * With no filters, what the toolbar says while nothing is selected. The rows' count in the table's noun by default
   * ("6 invoices"); a table showing one page of many gives its total.
   */
  summary?: React.ReactNode
  sticky?: boolean
}

export interface DataTableProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "children"> {
  columns: DataTableColumn[]
  rows: DataTableRow[]
  /** Names the table for screen readers: what the rows are. */
  caption: string
  /** What one row is and what several are, for the toolbar's count: { one: "issue", other: "issues" }. Rows otherwise. */
  noun?: { one: string; other: string }
  /** The field that keys each row. "id" by default. */
  rowKey?: string
  /** The column that names a row. The first column by default. */
  labelKey?: string
  /** A checkbox on every row and in the head. Selecting a row never opens it. */
  selectable?: boolean
  selectedKeys?: string[]
  defaultSelected?: string[]
  onSelectionChange?: (keys: string[]) => void
  /** Sorted by the server: pass the sort and change it in onSortChange. */
  sort?: DataTableSort | null
  /** Sorted here, starting from this. */
  defaultSort?: DataTableSort
  onSortChange?: (sort: DataTableSort) => void
  /** 48px rows, or 40px. One density per table, never tighter. */
  density?: "comfortable" | "compact"
  /** The rows scroll under a head that sticks. px, or any CSS length. */
  maxHeight?: number | string
  /** Under the rows, on the subtle surface: put Pagination here. Under the empty state it stays mounted, out of sight, so keep controls that must stay usable there out of it. */
  footer?: React.ReactNode
  /** A table that scrolls sideways fades its right edge, so the columns beyond it are seen to exist. Default false. */
  cue?: boolean
  /**
   * Pins the first column while a wide table scrolls sideways: the naming column, after the checkbox and the expander when there are
   * any. Its cells keep the row's wash (hover, selected) over an opaque surface, so scrolled cells never show through, and a hairline
   * marks its edge once the table scrolls. Under 640px the table is a list and there is nothing to pin.
   */
  pinFirstColumn?: boolean
  /**
   * Rows open a panel of detail under them: what it shows, from the row. Each row gets a button, "Details for [name]", with
   * aria-expanded and aria-controls, in front of the first column; the panel is a row of its own spanning the table. Opening a row
   * with `onRowClick` is a separate press. Under 640px the same button sits at the row's end and the panel under it.
   */
  renderDetail?: (row: DataTableRow) => React.ReactNode
  /**
   * The key of one row the others are read against (Today, in a Bear, Today, Bull table): a quiet tint on the surface-subtle ground, and a flag
   * before its name that reads "Reference row" (or `emphasisLabel`), so it is told by more than colour. Under 640px a badge says it.
   */
  emphasisRowKey?: string
  /** What the emphasised row is called, for its flag and its badge. "Reference row" by default. */
  emphasisLabel?: string
  /** The keys of the rows open, when the page holds them. */
  expandedKeys?: string[]
  /** The keys of the rows open at first, when the table holds them. */
  defaultExpanded?: string[]
  /** Called with the keys open after a row opens or closes. */
  onExpandedChange?: (keys: string[]) => void
  /**
   * Column heads take as many lines as their words need, aligned as the column is, and the head row grows with them: a table of many
   * narrow money columns need not scroll sideways, and no head is cut. A column with a `maxWidth` wraps its head without asking, since
   * its cells already wrap. Off by default: a head is one line.
   */
  wrapHeaders?: boolean
  /** A totals row under the rows, in their columns: plain data, like a row. Never sorted or selected, and a cell it leaves out stays blank. */
  totals?: DataTableRow
  /** A Toolbar above the table, told how many rows are selected. */
  toolbar?: DataTableToolbar
  /** The head stays; the rows wait as skeletons. */
  loading?: boolean
  loadingRows?: number
  /** Replaces the rows when they could not load, keeping the head. Name the system that failed. */
  error?: React.ReactNode | DataTableStateText
  /** Adds Try again to the error. */
  onRetry?: () => void
  /** Replaces the rows when there are none, keeping the head and the toolbar. */
  empty?: React.ReactNode | DataTableStateText
  /** Opens a row: the naming cell becomes its button, so rows open from the keyboard. */
  onRowClick?: (row: DataTableRow) => void
  /** Opens a row: the naming cell becomes its link. */
  rowHref?: (row: DataTableRow) => string | undefined
  /** Saves an editable cell. Return or resolve a message when the save failed. */
  onCellSave?: (row: DataTableRow, key: string, value: string) => ReturnType<EditableCellSave>
  /** The level of an empty or error state's title. */
  headingLevel?: 2 | 3 | 4 | 5 | 6
}

// -- Reading plain data, whatever shape it arrives in: some data crashed the reference's table (round 1). --

const isNumberStyle = (t: unknown): t is NumberStyle => (NUMBER_STYLES as readonly unknown[]).includes(t)
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v) && !React.isValidElement(v)
const missing = (v: unknown) => v === null || v === undefined || v === ""

function numberOf(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v
  return typeof n === "number" && Number.isFinite(n) ? n : null
}

/** The words a value reads as: a string, a number, or the title, name or label of an object. */
function wordsOf(v: unknown): string {
  if (missing(v)) return ""
  if (typeof v === "string") return v
  if (typeof v === "number" || typeof v === "boolean") return String(v)
  if (Array.isArray(v)) return v.map(wordsOf).filter(Boolean).join(", ")
  if (isObject(v)) return wordsOf(v.title ?? v.name ?? v.label ?? "")
  return ""
}

function badgeOf(v: unknown): ListRowBadge | null {
  if (missing(v)) return null
  if (isObject(v) && typeof v.label === "string") return { label: v.label, tone: (v.tone as BadgeTone) ?? "neutral" }
  const label = wordsOf(v)
  return label ? { label, tone: "neutral" } : null
}

function tagsOf(v: unknown): Array<{ label: string; color?: TagColor }> {
  const list = Array.isArray(v) ? v : missing(v) ? [] : [v]
  return list
    .map((t) => (isObject(t) ? { label: wordsOf(t.label ?? t.name), color: t.color as TagColor | undefined } : { label: wordsOf(t) }))
    .filter((t) => t.label)
}

const typeOf = (col: DataTableColumn): DataTableColumnType => col.type ?? "text"
const alignOf = (col: DataTableColumn) => col.align ?? (isNumberStyle(typeOf(col)) || typeOf(col) === "delta" || typeOf(col) === "actions" ? "end" : "start")
const length = (v: number | string | undefined) => (typeof v === "number" ? `${v}px` : v)
const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s)
/** "6 invoices", "1 invoice", or rows when the table names no noun. */
const countOf = (n: number, noun?: { one: string; other: string }) =>
  `${formatNumber(n)} ${n === 1 ? (noun?.one ?? "row") : (noun?.other ?? "rows")}`

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" })

function sortValue(col: DataTableColumn, v: unknown): number | string | null {
  const type = typeOf(col)
  if (isNumberStyle(type) || type === "delta" || type === "progress") return numberOf(v)
  const words = wordsOf(v)
  return words === "" ? null : words
}

/** Missing values go last, whichever way the column is sorted. */
function compareRows(a: DataTableRow, b: DataTableRow, col: DataTableColumn, direction: DataTableSort["direction"]) {
  const x = sortValue(col, a[col.key])
  const y = sortValue(col, b[col.key])
  if (x === null && y === null) return 0
  if (x === null) return 1
  if (y === null) return -1
  const order = typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y))
  return direction === "ascending" ? order : -order
}

// -- The row menu: the system's Menu, named for the record --

function menuFor(col: DataTableColumn, row: DataTableRow): MenuEntry[] {
  let entries: unknown
  try {
    entries = typeof col.items === "function" ? col.items(row) : col.items
  } catch {
    entries = []
  }
  if (!Array.isArray(entries)) return []
  return entries.flatMap((entry): MenuEntry[] => {
    if (entry === "separator") return ["separator"]
    if (isObject(entry) && typeof entry.group === "string") return [{ group: entry.group }]
    if (isObject(entry) && typeof entry.label === "string") {
      const action = entry as unknown as DataTableMenuAction
      return [{ ...action, onSelect: () => action.onSelect?.(row) }]
    }
    return []
  })
}

// Presses inside these never open the row: selecting a row never opens it (round 1).
const OWN_PRESS = 'a, button, input, textarea, select, label, [role="checkbox"], [role="menuitem"], [data-slot="editable-cell"], [data-slot="data-table-select"]'

/** Records in rows and columns, declared by column type, so a design and the product share one definition. */
export const DataTable = React.forwardRef<HTMLDivElement, DataTableProps>(function DataTable(
  {
    columns,
    rows,
    caption,
    noun,
    rowKey = "id",
    labelKey,
    selectable = false,
    selectedKeys,
    defaultSelected,
    onSelectionChange,
    sort,
    defaultSort,
    onSortChange,
    density = "comfortable",
    maxHeight,
    footer,
    cue = false,
    pinFirstColumn = false,
    wrapHeaders = false,
    emphasisRowKey,
    emphasisLabel = "Reference row",
    renderDetail,
    expandedKeys,
    defaultExpanded,
    onExpandedChange,
    totals,
    toolbar,
    loading = false,
    loadingRows = 5,
    error,
    onRetry,
    empty,
    onRowClick,
    rowHref,
    onCellSave,
    headingLevel = 3,
    className,
    ...rest
  },
  ref
) {
  const Link = useLink()
  const nested = React.useContext(cardNesting)
  const box = !nested
  const cols = React.useMemo(() => (Array.isArray(columns) ? columns.filter((c) => isObject(c) && typeof c.key === "string") : []), [columns])
  const safeRows = React.useMemo(() => (Array.isArray(rows) ? rows.filter(isObject) : []), [rows])
  // A column that asks for it (fixed) carries one number of decimals on every row, so the points line up: $13,180.00 beside $14,210.50.
  const digitsByColumn = React.useMemo(() => {
    const out = new Map<string, number>()
    for (const col of columns) {
      const style = typeOf(col)
      // A set number of decimals is the column's own, whatever its rows hold, so a whole-dollar column still reads to the cent.
      const set = numberOf(col.decimals)
      if (set !== null && ["number", "currency", "percent"].includes(style as string)) {
        out.set(col.key, Math.max(0, Math.min(6, Math.floor(set))))
        continue
      }
      if (!col.fixed || !isNumberStyle(style)) continue
      const places = columnDigits(safeRows.map((r) => numberOf(r[col.key])).filter((n): n is number => n !== null), style)
      if (places !== undefined) out.set(col.key, places)
    }
    return out
  }, [columns, safeRows])
  const figureOf = (col: DataTableColumn, value: unknown, style: NumberStyle) => {
    const places = digitsByColumn.get(col.key)
    return places === undefined ? formatNumber(numberOf(value), style) : formatNumber(numberOf(value), style, { digits: places, fixed: true })
  }
  // The naming column holds each row's link or button, so a labelKey that names no column falls back to the
  // first, and every row can still be opened.
  const nameKey = (labelKey && cols.some((c) => c.key === labelKey) ? labelKey : cols.find((c) => typeOf(c) !== "actions")?.key) ?? ""
  const keyOf = React.useCallback((row: DataTableRow, index: number) => (missing(row[rowKey]) ? String(index) : String(row[rowKey])), [rowKey])
  const openable = Boolean(onRowClick || rowHref)
  const expandable = typeof renderDetail === "function"
  const detailBase = React.useId().replace(/[^A-Za-z0-9_-]/g, "")

  // -- Sorting: here from defaultSort, or by the server through sort and onSortChange. --
  const [ownSort, setOwnSort] = React.useState<DataTableSort | null>(defaultSort ?? null)
  const given = sort !== undefined ? sort : ownSort
  const givenKey = given && typeof given.key === "string" ? given.key : null
  const givenDirection = given?.direction === "descending" ? "descending" : "ascending"
  const current = React.useMemo<DataTableSort | null>(() => (givenKey ? { key: givenKey, direction: givenDirection } : null), [givenKey, givenDirection])
  const [spoken, setSpoken] = React.useState("")
  const shown = React.useMemo(() => {
    // A row with nothing in its naming column is named by its key, so a menu or a checkbox still says which row.
    const list = safeRows.map((row, index) => {
      const key = keyOf(row, index)
      return { row, key, name: wordsOf(row[nameKey]) || key }
    })
    const col = current ? cols.find((c) => c.key === current.key) : undefined
    // Server-sorted rows arrive in order; rows sorted here keep their order among equals.
    if (sort === undefined && col && current) list.sort((a, b) => compareRows(a.row, b.row, col, current.direction))
    return list
  }, [safeRows, current, sort, cols, keyOf, nameKey])
  const pressSort = (col: DataTableColumn) => {
    const next: DataTableSort =
      current?.key === col.key
        ? { key: col.key, direction: current.direction === "ascending" ? "descending" : "ascending" }
        : { key: col.key, direction: "ascending" }
    if (sort === undefined) setOwnSort(next)
    onSortChange?.(next)
    setSpoken(`Sorted by ${lowerFirst(col.label)}, ${next.direction}`)
  }

  // -- Selection, of rows on screen only: bulk actions acted on rows that were not on screen (round 3). --
  const [ownSelected, setOwnSelected] = React.useState<string[]>(Array.isArray(defaultSelected) ? defaultSelected.map(String) : [])
  const selected = Array.isArray(selectedKeys) ? selectedKeys.map(String) : ownSelected
  const keys = shown.map((s) => s.key)
  const onScreen = new Set(keys)
  const chosen = keys.filter((k) => selected.includes(k))
  const setSelected = (next: string[]) => {
    const ordered = keys.filter((k) => next.includes(k))
    if (!Array.isArray(selectedKeys)) setOwnSelected(ordered)
    onSelectionChange?.(ordered)
  }
  // Rows that leave the screen leave the selection.
  React.useEffect(() => {
    if (selected.some((k) => !onScreen.has(k))) setSelected(chosen)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys.join("\u0000")])
  // Shift with a press or with Space selects the run from the last row pressed.
  const anchor = React.useRef<string | null>(null)
  const shift = React.useRef(false)
  const toggle = (key: string, on: boolean) => {
    const range = shift.current && anchor.current !== null && anchor.current !== key && onScreen.has(anchor.current)
    shift.current = false
    let next: string[]
    if (range) {
      const a = keys.indexOf(anchor.current as string)
      const b = keys.indexOf(key)
      const run = keys.slice(Math.min(a, b), Math.max(a, b) + 1)
      next = on ? [...chosen, ...run] : chosen.filter((k) => !run.includes(k))
      // A shift press also selects text between the two rows; take that away.
      window.getSelection()?.removeAllRanges()
    } else {
      next = on ? [...chosen, key] : chosen.filter((k) => k !== key)
    }
    anchor.current = key
    setSelected(next)
  }
  const allOn = keys.length > 0 && chosen.length === keys.length
  const someOn = chosen.length > 0 && !allOn
  const selectAll = () => setSelected(allOn ? [] : keys)
  const rowBox = (key: string, name: string) => (
    <CheckboxBox
      checked={chosen.includes(key)}
      onCheckedChange={(next) => toggle(key, next === true)}
      onPointerDown={(event) => { shift.current = event.shiftKey }}
      onKeyDown={(event) => { if (event.key === " ") shift.current = event.shiftKey }}
      aria-label={`Select ${name}`}
    />
  )

  // -- Expanded rows, by key, so a row that moves (a sort, a page of new rows) keeps its panel. --
  const [ownExpanded, setOwnExpanded] = React.useState<string[]>(Array.isArray(defaultExpanded) ? defaultExpanded.map(String) : [])
  const expanded = Array.isArray(expandedKeys) ? expandedKeys.map(String) : ownExpanded
  const opened = keys.filter((k) => expanded.includes(k))
  const toggleOpen = (key: string) => {
    const next = opened.includes(key) ? opened.filter((k) => k !== key) : [...opened, key]
    if (!Array.isArray(expandedKeys)) setOwnExpanded(next)
    onExpandedChange?.(next)
  }
  const detailId = (key: string) => `${detailBase}-detail-${keys.indexOf(key)}`
  /** The button that opens a row's panel: named for the row, saying whether it is open, at a touch target on touch. */
  const expander = (key: string, name: string) => {
    const open = opened.includes(key)
    return (
      <button
        type="button"
        data-slot="data-table-expand"
        aria-expanded={open}
        aria-controls={open ? detailId(key) : undefined}
        aria-label={`Details for ${name}`}
        onClick={() => toggleOpen(key)}
        className="inline-flex size-8 items-center justify-center rounded-xs text-text-muted hover:bg-hover hover:text-text-strong pointer-coarse:size-11"
      >
        <Icon name="ChevronRight" size={16} className={cn("transition-transform motion-reduce:transition-none", open && "rotate-90")} />
      </button>
    )
  }

  // -- The scroll box: a named region that takes focus when the table is wider or taller than its box. --
  const scroller = React.useRef<HTMLDivElement | null>(null)
  const [scrolls, setScrolls] = React.useState({ x: false, y: false, w: 0 })
  React.useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const measure = () => {
      const x = el.scrollWidth > el.clientWidth + 1
      const y = el.scrollHeight > el.clientHeight + 1
      setScrolls((s) => (s.x === x && s.y === y && s.w === el.clientWidth ? s : { x, y, w: el.clientWidth }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    return () => observer.disconnect()
  }, [])
  const scrollable = scrolls.x || scrolls.y

  // -- States: the head and the toolbar stay; the rows give way. --
  const view = loading ? "loading" : !missing(error) && error !== false ? "error" : shown.length ? "rows" : "empty"
  const emptyNode =
    view === "empty" ? stateView(empty as React.ReactNode | DataTableStateText, { kind: "empty", headingLevel, fallback: `No ${lowerFirst(caption)} yet.` }) : null
  const errorNode =
    view === "error" ? stateView(error as React.ReactNode | DataTableStateText, { kind: "error", headingLevel, onRetry, fallback: "These rows could not load." }) : null
  // Under the empty state the footer steps out of sight, because the state already says nothing matches, but
  // stays mounted: a live count in it then says so, and speaks again when the rows come back.
  const footed = Boolean(footer) && view !== "empty"

  // -- Cells --
  // On touch the row's link and each sort button take their whole cell as the tap area (48 or 40px of row, 40px of
  // head), through an ::after stretched over the cell, with no change to how they look. The naming cell is made the
  // positioned box for it; the head's cells already are, because they stick.
  const stretch = "pointer-coarse:after:absolute pointer-coarse:after:inset-0"
  const openClass = cn("rounded-xs text-left type-label text-text-strong underline-offset-4 hover:underline", stretch)
  const opener = (row: DataTableRow, content: React.ReactNode) => {
    const href = rowHref?.(row)
    if (href) {
      return (
        <Link href={href} data-slot="data-table-open" className={openClass}>
          {content}
        </Link>
      )
    }
    if (onRowClick) {
      return (
        <button type="button" data-slot="data-table-open" onClick={() => onRowClick(row)} className={openClass}>
          {content}
        </button>
      )
    }
    return content
  }

  const cellContent = (col: DataTableColumn, row: DataTableRow, name: string): React.ReactNode => {
    const type = typeOf(col)
    const value = row[col.key]
    const naming = col.key === nameKey
    const none = <span className="text-text-subtle">{col.empty ?? "Not set"}</span>

    if (col.render) {
      let drawn: React.ReactNode = null
      try {
        drawn = col.render(row)
      } catch {
        drawn = null
      }
      return naming && (typeof drawn === "string" || typeof drawn === "number") ? opener(row, drawn) : drawn ?? none
    }
    if (type === "actions") return <Menu label={`More actions for ${name}`} items={menuFor(col, row)} align="end" />
    // The naming column holds the row's link or button and names the record, so it is never edited in place.
    if (col.editable && !naming) {
      return (
        <EditableCell
          value={numberOf(value) ?? (missing(value) ? null : wordsOf(value))}
          label={`${col.label} for ${name}`}
          format={isNumberStyle(type) ? type : undefined}
          empty={col.empty}
          align={alignOf(col)}
          validate={col.validate ? (v) => col.validate?.(v, row) : undefined}
          onSave={onCellSave ? (v) => onCellSave(row, col.key, v) : undefined}
        />
      )
    }
    if (isNumberStyle(type)) {
      const figure = figureOf(col, value, type)
      return figure ? (naming ? opener(row, figure) : figure) : none
    }
    switch (type) {
      case "delta":
        return numberOf(value) === null ? none : <Delta value={numberOf(value)} format={col.format ?? "percent"} goodWhen={col.goodWhen} />
      case "progress": {
        const n = numberOf(value)
        if (n === null) return none
        const end = col.max && col.max > 0 ? col.max : 100
        const words = end === 100 ? formatNumber(n, "percent", { digits: 0 }) : `${formatNumber(n, col.format ?? "number")} of ${formatNumber(end, col.format ?? "number")}`
        return <Progress label={words} value={n} max={end} size="sm" className="w-32" />
      }
      case "badge": {
        const b = badgeOf(value)
        return b ? <Badge tone={b.tone ?? "neutral"}>{b.label}</Badge> : none
      }
      case "tags": {
        const list = tagsOf(value)
        return list.length ? (
          <span className="flex flex-wrap gap-1.5">
            {list.map((t, i) => (
              <Tag key={`${t.label}-${i}`} color={t.color}>
                {t.label}
              </Tag>
            ))}
          </span>
        ) : (
          none
        )
      }
      case "person": {
        const who = isObject(value) ? { name: wordsOf(value.name), src: typeof value.src === "string" ? value.src : undefined } : { name: wordsOf(value) }
        if (!who.name) return none
        return (
          <span className="flex items-center gap-2.5">
            {/* The name is beside it, so the picture is not read as well. */}
            <Avatar name={who.name} src={who.src} size={28} aria-hidden="true" />
            {naming ? opener(row, who.name) : <span className="text-text">{who.name}</span>}
          </span>
        )
      }
      case "stack": {
        const title = isObject(value) ? wordsOf(value.title) : wordsOf(value)
        const sub = isObject(value) ? wordsOf(value.sub) : ""
        if (!title) return none
        return (
          <span className="flex flex-col py-1.5">
            {naming ? opener(row, title) : <span className="type-label text-text-strong">{title}</span>}
            {sub ? <span className="type-meta text-text-subtle">{sub}</span> : null}
          </span>
        )
      }
      case "strong": {
        const words = wordsOf(value)
        return words ? naming ? opener(row, words) : <span className="type-label text-text-strong">{words}</span> : none
      }
      default: {
        const words = wordsOf(value)
        return words ? (naming ? opener(row, words) : words) : none
      }
    }
  }

  /** What a column reads as on the phone list's meta line: short, and nothing for a missing value. */
  const phoneWords = (col: DataTableColumn, row: DataTableRow, keepEmpty = false): string => {
    const type = typeOf(col)
    const value = row[col.key]
    // On the list a missing number says so, as it does in the table, so every row carries the same lines. Totals leave it blank.
    const none = keepEmpty ? (col.empty ?? "—") : ""
    if (isNumberStyle(type)) return figureOf(col, value, type) || none
    if (type === "delta") {
      const n = numberOf(value)
      return n === null ? none : `${n > 0 ? "+" : ""}${formatNumber(n, col.format ?? "percent")}`
    }
    if (type === "progress") {
      const n = numberOf(value)
      return n === null ? none : formatNumber((n / (col.max && col.max > 0 ? col.max : 100)) * 100, "percent", { digits: 0 })
    }
    // A stack keeps its second line on the phone, as it shows it at desktop width: a field folded into it is not lost.
    if (type === "stack") return isObject(value) ? [wordsOf(value.title), wordsOf(value.sub)].filter(Boolean).join(" · ") : wordsOf(value)
    if (type === "badge") return badgeOf(value)?.label ?? ""
    return wordsOf(value)
  }

  const nameCol = cols.find((c) => c.key === nameKey)
  const phone = {
    meta: cols.filter((c) => c.key !== nameKey && typeOf(c) !== "actions" && ["meta", "labelled"].includes(c.phone ?? (typeOf(c) === "badge" ? "badge" : "meta"))),
    badge: cols.filter((c) => c.key !== nameKey && typeOf(c) !== "actions" && (c.phone ?? (typeOf(c) === "badge" ? "badge" : "meta")) === "badge"),
    // The row's own actions, each drawn as its cell draws it, at the row's end before the menu. Every column that asks for it
    // (phone: "action") keeps its button on the phone: a row action in a column that was folded into the meta line's words
    // could not be pressed there, and only the first of several used to survive.
    primaries: cols.filter((c) => c.key !== nameKey && typeOf(c) !== "actions" && c.phone === "action"),
    actions: cols.find((c) => typeOf(c) === "actions" && c.phone !== "hidden"),
  }

  // The totals read as the phone list reads a value: plain words, and nothing where a total has none, since
  // "Not set" on a total says data is missing when nothing is (a pilot's round 4).
  const sums = isObject(totals) && view === "rows" ? totals : null
  const sumOf = (col: DataTableColumn) => (sums && typeOf(col) !== "actions" ? phoneWords(col, sums) : "")

  const rowHeight = density === "compact" ? "h-(--row-compact)" : undefined
  // Inside a card, the first and last cells line up with the card's own 24px inset.
  const edge = nested ? "first:pl-6 last:pr-6" : undefined
  const colCount = cols.length + (selectable ? 1 : 0) + (expandable ? 1 : 0)
  // Pinned: the checkbox (3rem), the expander (2.5rem) and the naming column, each held at the left by what sits before it.
  const SELECT_W = 48
  const EXPAND_W = 40
  const pinned = pinFirstColumn && view !== "loading"
  const firstData = cols.find((c) => typeOf(c) !== "actions")?.key
  const leftOf = (which: "select" | "expand" | "first") => (which === "select" ? 0 : which === "expand" ? (selectable ? SELECT_W : 0) : (selectable ? SELECT_W : 0) + (expandable ? EXPAND_W : 0))
  // An opaque ground with the row's own wash over it, so a cell scrolled under a pinned one never shows through, hovered or selected.
  const pinBody = "sticky z-[1] bg-surface bg-linear-to-r from-(--row-wash) to-(--row-wash)"

  // An editable column says so in its head, with a pencil, so its cells can be found without hovering.
  const headLabel = (col: DataTableColumn) =>
    col.editable ? (
      <>
        {col.label}
        <Icon name="Pencil" size={12} className="text-text-subtle" />
      </>
    ) : (
      col.label
    )

  const onRowPress = (event: React.MouseEvent<HTMLElement>) => {
    if (!openable) return
    const target = event.target as HTMLElement
    if (target.closest(OWN_PRESS)) return
    // Someone selecting text in a row is reading it, not opening it.
    if (window.getSelection()?.toString()) return
    event.currentTarget.querySelector<HTMLElement>('[data-slot="data-table-open"]')?.click()
  }

  const table = (
    <Table
      data-density={density}
      aria-busy={view === "loading" || undefined}
      containerRef={scroller}
      containerProps={{
        role: scrollable ? "region" : undefined,
        "aria-label": scrollable ? caption : undefined,
        tabIndex: scrollable ? 0 : undefined,
        "data-scrolls": scrollable ? (scrolls.x ? "x" : "y") : undefined,
        // The head is 40px: scrolling to a focused row leaves it clear of the head, so sticking never hides focus.
        className: cn("overflow-auto focus-visible:outline-offset-[-2px]", wrapHeaders || cols.some((c) => c.maxWidth !== undefined) ? "scroll-pt-16" : "scroll-pt-10", box && "rounded-t-[calc(var(--radius-md)-1px)]", box && !footed && "rounded-b-[calc(var(--radius-md)-1px)]"),
        style: maxHeight !== undefined ? { maxHeight: length(maxHeight) } : undefined,
      } as React.HTMLAttributes<HTMLDivElement>}
    >
      <caption className="sr-only">{caption}</caption>
      <TableHeader>
        <TableRow className="h-10 hover:[--row-wash:transparent]">
          {selectable ? (
            <TableHead data-slot="data-table-select" style={pinned ? { left: leftOf("select") } : undefined} className={cn("sticky top-0 z-[2] w-12 pr-0", pinned && "left-0 z-[4]", edge)}>
              <span className="flex items-center">
                <CheckboxBox
                  checked={allOn ? true : someOn ? "indeterminate" : false}
                  onCheckedChange={selectAll}
                  disabled={view !== "rows"}
                  aria-label="Select all rows shown"
                />
              </span>
            </TableHead>
          ) : null}
          {expandable ? (
            <TableHead data-slot="data-table-expand-head" style={pinned ? { left: leftOf("expand") } : undefined} className={cn("sticky top-0 z-[2] w-10 min-w-10 max-w-10 px-0 first:pl-2", pinned && "z-[4]")}>
              <span className="sr-only">Details</span>
            </TableHead>
          ) : null}
          {cols.map((col) => {
            const type = typeOf(col)
            const end = alignOf(col) === "end"
            const sorted = current?.key === col.key ? current.direction : undefined
            const sticky = type === "actions"
            const pin = pinned && col.key === firstData
            const wraps = wrapHeaders || col.maxWidth !== undefined
            return (
              <TableHead
                key={col.key}
                scope="col"
                aria-sort={sorted}
                data-slot="data-table-head"
                style={{ width: length(col.width), maxWidth: length(col.maxWidth), ...(pin ? { left: leftOf("first") } : null) }}
                className={cn(
                  "sticky top-0 z-[2]",
                  pin && "z-[4]",
                  pin && scrolls.x && "border-r",
                  wraps && "h-auto min-h-10 py-2 leading-tight whitespace-normal text-balance",
                  edge,
                  end && "text-right",
                  sorted && "text-text-strong",
                  sticky && "right-0 z-[3]",
                  sticky && scrolls.x && "border-l"
                )}
              >
                {sticky ? (
                  <span className="sr-only">{col.label}</span>
                ) : col.sortable ? (
                  <button
                    type="button"
                    data-slot="data-table-sort"
                    onClick={() => pressSort(col)}
                    className={cn(
                      // Top-aligned, so a head whose icon leads still sits on the same line as the plain heads.
                      "-mx-1 inline-flex items-center gap-1 rounded-xs px-1 align-top uppercase hover:text-text-strong focus-visible:outline-offset-0",
                      stretch,
                      end && "flex-row-reverse",
                      wraps && "text-balance",
                      wraps && (end ? "text-right" : "text-left")
                    )}
                  >
                    {headLabel(col)}
                    <Icon
                      name={sorted === "ascending" ? "ArrowUp" : sorted === "descending" ? "ArrowDown" : "ChevronsUpDown"}
                      size={12}
                      strokeWidth={2.5}
                      className={sorted ? "text-text-strong" : "text-text-subtle"}
                    />
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 align-top">{headLabel(col)}</span>
                )}
              </TableHead>
            )
          })}
        </TableRow>
      </TableHeader>
      <TableBody>
        {view === "loading"
          ? Array.from({ length: Math.max(1, Math.min(25, Math.floor(Number(loadingRows)) || 5)) }, (_, i) => (
              <TableRow key={`loading-${i}`} aria-hidden="true" data-slot="data-table-skeleton-row" className={cn(rowHeight, "hover:[--row-wash:transparent]")}>
                {selectable ? (
                  <TableCell className={cn("pr-0", edge)}>
                    <Skeleton width={18} height={18} />
                  </TableCell>
                ) : null}
                {expandable ? <TableCell className="w-10 px-0 first:pl-2" /> : null}
                {cols.map((col, j) => {
                  const end = alignOf(col) === "end"
                  const widths = end ? [56, 72, 48, 64] : [128, 96, 112, 80]
                  return (
                    <TableCell key={col.key} className={edge}>
                      <Skeleton height={12} width={typeOf(col) === "actions" ? 20 : widths[(i + j) % widths.length]} className={end ? "items-end" : undefined} />
                    </TableCell>
                  )
                })}
              </TableRow>
            ))
          : view === "rows"
            ? shown.map(({ row, key, name }) => {
                const on = chosen.includes(key)
                const open = expandable && opened.includes(key)
                const emphasised = emphasisRowKey !== undefined && emphasisRowKey !== null && String(emphasisRowKey) === key
                return (
                  <React.Fragment key={key}>
                  <TableRow
                    data-state={on ? "selected" : undefined}
                    data-key={key}
                    onClick={onRowPress}
                    data-open={open || undefined}
                    data-emphasis={emphasised || undefined}
                    // An open row is not washed: the table's rows take the hover wash for any open control (a menu), and a row that
                    // stays open would hold it for good, under text the wash was never solved for (the subtle second line: 4.3:1).
                    className={cn(rowHeight, openable && "cursor-pointer", open && "not-data-[state=selected]:[--row-wash:transparent]!", emphasised && "[--row-wash:var(--surface-subtle)]")}
                  >
                    {selectable ? (
                      <TableCell
                        data-slot="data-table-select"
                        style={pinned ? { left: leftOf("select") } : undefined}
                        className={cn("w-12 pr-0", pinned && pinBody, pinned && !expandable && scrolls.x && "border-r", edge)}
                        onPointerDown={(event) => { shift.current = event.shiftKey }}
                        // The whole cell is the checkbox's target, so a press beside the box never opens the row.
                        onClick={(event) => {
                          if ((event.target as HTMLElement).closest('[role="checkbox"]')) return
                          event.currentTarget.querySelector<HTMLElement>('[role="checkbox"]')?.click()
                        }}
                      >
                        <span className="flex items-center">{rowBox(key, name)}</span>
                      </TableCell>
                    ) : null}
                    {expandable ? (
                      <TableCell data-slot="data-table-expand-cell" style={pinned ? { left: leftOf("expand") } : undefined} className={cn("w-10 min-w-10 max-w-10 px-0 first:pl-2", pinned && pinBody)}>
                        <span className="flex items-center justify-center">{expander(key, name)}</span>
                      </TableCell>
                    ) : null}
                    {cols.map((col) => {
                      const type = typeOf(col)
                      const end = alignOf(col) === "end"
                      const sticky = type === "actions"
                      const pin = pinned && col.key === firstData
                      return (
                        <TableCell
                          key={col.key}
                          data-slot="data-table-cell"
                          data-type={type}
                          style={{ ...(col.maxWidth !== undefined ? { maxWidth: length(col.maxWidth) } : null), ...(pin ? { left: leftOf("first") } : null) }}
                          className={cn(
                            edge,
                            pin && pinBody,
                            pin && scrolls.x && "border-r",
                            end && "text-right",
                            openable && col.key === nameKey && "pointer-coarse:relative",
                            (col.wrap || col.maxWidth !== undefined) && "whitespace-normal",
                            col.wrap && col.maxWidth === undefined && "min-w-48",
                            // The actions column sticks to the right edge while a wide table scrolls, on the row's own wash.
                            sticky && "sticky right-0 bg-surface bg-linear-to-r from-(--row-wash) to-(--row-wash) py-0 pr-2",
                            sticky && scrolls.x && "border-l"
                          )}
                        >
                          {emphasised && col.key === nameKey ? (
                            <span className="flex items-center gap-2">
                              <Icon name="Flag" size={14} aria-hidden="true" className="shrink-0 text-text-muted" />
                              <span className="sr-only">{emphasisLabel}: </span>
                              {cellContent(col, row, name)}
                            </span>
                          ) : (
                            cellContent(col, row, name)
                          )}
                        </TableCell>
                      )
                    })}
                  </TableRow>
                  {open ? (
                    <TableRow data-slot="data-table-detail" id={detailId(key)} className="h-auto hover:[--row-wash:transparent]">
                      <TableCell colSpan={colCount} className="p-0 whitespace-normal first:pl-0 last:pr-0">
                        {/* Held at the left and as wide as the scroll box, so a wide table's panel is read without scrolling. */}
                        <div data-slot="data-table-detail-panel" className="sticky left-0 box-border bg-surface-subtle px-4 py-4" style={{ width: scrolls.w || undefined, maxWidth: "100%" }}>
                          {renderDetail?.(row)}
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : null}
                  </React.Fragment>
                )
              })
            : (
              <TableRow data-slot="data-table-state" className="h-auto hover:[--row-wash:transparent]">
                <TableCell colSpan={colCount} className="p-0 whitespace-normal first:pl-0 last:pr-0">
                  {view === "error" ? errorNode : emptyNode}
                </TableCell>
              </TableRow>
            )}
      </TableBody>
      {sums ? (
        // Its own foot, after the rows whatever the sort, with the hairline on its cells as the rows have theirs.
        <tfoot data-slot="data-table-totals">
          <TableRow className={cn(rowHeight, "hover:[--row-wash:transparent]")}>
            {selectable ? <TableCell className={cn("border-t border-b-0", edge)} /> : null}
            {expandable ? <TableCell className="w-10 border-t border-b-0 px-0" /> : null}
            {cols.map((col) => (
              <TableCell
                key={col.key}
                data-type={typeOf(col)}
                className={cn("border-t border-b-0 type-label text-text-strong", edge, alignOf(col) === "end" && "text-right")}
              >
                {sumOf(col)}
              </TableCell>
            ))}
          </TableRow>
        </tfoot>
      ) : null}
    </Table>
  )

  const list = (
    <>
      {selectable && view === "rows" ? (
        <div data-slot="data-table-select-all" className={cn("border-b border-line py-2", nested ? "px-6" : "px-4")}>
          <Checkbox label="Select all" checked={allOn} indeterminate={someOn} onChange={selectAll} />
        </div>
      ) : null}
      <List
        boxed={false}
        loading={view === "loading"}
        error={errorNode}
        empty={emptyNode}
        headingLevel={headingLevel}
        // The rows' washes round to the box's corners where they meet them, so nothing needs clipping.
        className={cn(
          box && !selectable && "[&>li:first-child]:rounded-t-[calc(var(--radius-md)-1px)]",
          box && !footed && !sums && "[&>li:last-child]:rounded-b-[calc(var(--radius-md)-1px)]"
        )}
      >
        {view === "rows"
          ? shown.map(({ row, key, name }) => {
              // The naming column is the row's title; a stack's second line under it leads the meta line instead.
              const naming = row[nameKey]
              const namingSub = nameCol && typeOf(nameCol) === "stack" && isObject(naming) ? wordsOf(naming.sub) : ""
              // A column that draws its own cell (render) reads as that cell does at desktop width: the same formatted words, and on a row
              // that opens nothing the same link too. A row that is itself a link holds no other link, so there it is the same words.
              const opens = Boolean(rowHref?.(row) || onRowClick)
              const words: React.ReactNode[] = phone.meta
                .map((col): React.ReactNode => {
                  if (col.render && cols.includes(col)) {
                    let drawn: React.ReactNode = null
                    try {
                      drawn = col.render(row)
                    } catch {
                      drawn = null
                    }
                    const said = opens ? plainText(drawn) : drawn
                    if (said === "" || said === null || said === undefined || said === false) return ""
                    return col.phone === "labelled" ? <React.Fragment key={col.key}>{col.label} {said}</React.Fragment> : <React.Fragment key={col.key}>{said}</React.Fragment>
                  }
                  const said = phoneWords(col, row, true)
                  return said && col.phone === "labelled" ? `${col.label} ${said}` : said
                })
                .filter((w) => w !== "" && w !== null && w !== undefined && w !== false)
              if (namingSub) words.unshift(namingSub)
              const badges = phone.badge.map((col) => badgeOf(row[col.key])).filter((b): b is ListRowBadge => b !== null)
              if (emphasisRowKey !== undefined && emphasisRowKey !== null && String(emphasisRowKey) === key) badges.unshift({ label: emphasisLabel, tone: "neutral" })
              const primaries = phone.primaries.map((col) => <React.Fragment key={col.key}>{cellContent(col, row, name)}</React.Fragment>)
              const menu = phone.actions ? <Menu label={`More actions for ${name}`} items={menuFor(phone.actions, row)} align="end" /> : null
              const toggle = expandable ? expander(key, name) : null
              const parts = [...primaries, toggle, menu].filter(Boolean)
              const open = expandable && opened.includes(key)
              return (
                <React.Fragment key={key}>
                <ListRow
                  data-key={key}
                  title={name}
                  meta={words.length ? words.map((w, i) => <React.Fragment key={i}>{i > 0 ? " · " : null}{w}</React.Fragment>) : undefined}
                  badges={badges.length ? badges : undefined}
                  leading={selectable ? rowBox(key, name) : undefined}
                  action={
                    parts.length > 1 ? (
                      <span data-slot="data-table-phone-actions" className="flex items-center gap-2">
                        {parts}
                      </span>
                    ) : (parts[0] ?? undefined)
                  }
                  href={rowHref?.(row)}
                  onClick={!rowHref && onRowClick ? () => onRowClick(row) : undefined}
                  className={chosen.includes(key) ? "bg-selected hover:bg-selected-strong" : undefined}
                />
                {open ? (
                  <li data-slot="data-table-detail" id={detailId(key)} className={cn("border-t border-line bg-surface-subtle py-3", nested ? "px-6" : "px-4")}>
                    {renderDetail?.(row)}
                  </li>
                ) : null}
                </React.Fragment>
              )
            })
          : null}
      </List>
      {sums ? (
        <div data-slot="data-table-totals" className={cn("border-t border-line py-3", nested ? "px-6" : "px-4")}>
          <p className="type-label text-text-strong">{nameCol ? sumOf(nameCol) : null}</p>
          <p className="type-meta text-text-muted">
            {cols
              .filter((c) => c.key !== nameKey && c.phone !== "hidden" && sumOf(c))
              .map((c) => `${c.label} ${sumOf(c)}`)
              .join(" · ")}
          </p>
        </div>
      ) : null}
    </>
  )

  return (
    <div ref={ref} data-slot="data-table" data-state={view} className={cn("@container flex min-w-0 flex-col", className)} {...rest}>
      {toolbar ? (
        <Toolbar
          label={toolbar.label}
          sticky={toolbar.sticky}
          className={nested ? "bg-surface" : undefined}
          selectedCount={chosen.length}
          bulkActions={(toolbar.bulkActions ?? []).map((action) => ({
            label: action.label,
            icon: action.icon,
            variant: action.variant,
            disabled: action.disabled,
            onSelect: () => action.onSelect?.(chosen),
          }))}
          onClearSelection={() => setSelected([])}
          // A toolbar with no filters says how many rows there are, in the space the selected count takes, so the
          // row is never blank and selecting never moves the table.
          summary={toolbar.summary ?? (view === "rows" ? countOf(shown.length, noun) : null)}
        >
          {toolbar.children}
        </Toolbar>
      ) : null}
      <div data-slot="data-table-box" data-boxed={box || undefined} className={cn("min-w-0", box && "rounded-md border border-line bg-surface")}>
        {/* Under 640px of its own width the same rows show as a list: no table scrolls a phone sideways (round 4). */}
        <div
          data-slot="data-table-wide"
          className={cn(
            "@max-[639px]:hidden",
            cue &&
              "relative after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:hidden after:w-10 after:bg-linear-to-l after:from-surface after:to-transparent after:content-[''] has-[[data-scrolls=x]]:after:block"
          )}
        >
          {table}
        </div>
        <div data-slot="data-table-list" className="hidden @max-[639px]:block">
          {list}
        </div>
        {footer ? (
          <div
            data-slot="data-table-footer"
            className={footed ? cn("border-t border-line bg-surface-subtle py-2.5", nested ? "px-6" : "px-4", box && "rounded-b-[calc(var(--radius-md)-1px)]") : "sr-only"}
          >
            {footer}
          </div>
        ) : null}
      </div>
      {/* Polite, and only on change: a new sort is read out, never the one the table loads with. */}
      <p data-slot="data-table-status" role="status" className="sr-only">
        {view === "loading" ? `Loading ${lowerFirst(caption)}` : spoken}
      </p>
    </div>
  )
})
