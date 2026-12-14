"use client"

import * as React from "react"

import { Button as ButtonBase } from "@/components/ui/button"
import {
  Dialog as DialogRoot,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  dialogCloseClass,
  dialogDescriptionClass,
  dialogPanelClass,
  dialogTitleClass,
} from "@/components/ui/dialog"
import { useMergedRef } from "@/lib/refs"
import { cn } from "@/lib/utils"

import { Icon } from "./icon"

export type DialogWidth = 400 | 520 | 720 | 1440
export type OverlayHeadingLevel = 2 | 3 | 4

const WIDTH: Record<DialogWidth, string> = { 400: "max-w-[400px]", 520: "max-w-[520px]", 720: "max-w-[720px]", 1440: "max-w-[1440px]" }

/** "light" or "dark", from the nearest element that sets a theme, by data-theme (Root) or by class (next-themes). */
function themeOf(el: Element | null | undefined): "light" | "dark" | undefined {
  const scope = el?.closest("[data-theme], .dark, .light")
  if (!scope) return undefined
  const named = scope.getAttribute("data-theme")
  if (named === "dark" || named === "light") return named
  return scope.classList.contains("dark") ? "dark" : "light"
}

/**
 * The theme a portal has to carry: the theme of the place it opened from, only where that differs from
 * the page's own. Otherwise the portal inherits from the document root and keeps following it, so
 * switching the theme from inside an open dialog switches the dialog as well. Shared by Menu.
 */
export function portalTheme(from: Element | null | undefined) {
  const own = themeOf(from)
  return own && own !== (themeOf(document.documentElement) ?? "light") ? own : undefined
}

// Each open overlay's opener, so an overlay opened as another closes can inherit it.
const openers = new WeakMap<Element, HTMLElement>()

/**
 * What opened an overlay. A menu's action goes with its menu, so an overlay opened from one (a
 * destructive action's confirmation) counts the menu's trigger as its opener. An overlay opened from
 * one that is closing at the same moment (a palette's command, a dialog's next step) takes that one's
 * opener, because what had focus is about to go with it.
 */
function openerOf(active: Element | null) {
  if (!(active instanceof HTMLElement) || active === document.body) return null
  const labelledBy = active.closest('[role="menu"]')?.getAttribute("aria-labelledby")
  const trigger = labelledBy ? document.getElementById(labelledBy) : null
  if (trigger) return trigger
  const closing = active.closest('[data-state="closed"]')
  return (closing && openers.get(closing)) || active
}

/**
 * What had focus when an overlay opened, and the theme of the place it opened from, both read in a
 * layout effect, before Radix moves focus in. On close, focus goes straight back to the opener, or to
 * `returnFocus` when nothing had focus (a palette opened by shortcut), unless something else has taken
 * focus by then (a route change, the next dialog). Attach `contentRef` to the overlay. Shared by Sheet
 * and CommandMenu.
 */
export function useOverlayOpener(open: boolean, returnFocus?: React.RefObject<HTMLElement | null>) {
  const opener = React.useRef<HTMLElement | null>(null)
  const content = React.useRef<HTMLElement | null>(null)
  // A callback, because Radix's portal mounts the overlay a commit after it opens: by the time the
  // overlay attaches, its opener is known and can be recorded against it.
  const contentRef = React.useCallback((node: HTMLElement | null) => {
    content.current = node
    if (node && opener.current) openers.set(node, opener.current)
  }, [])
  const wasOpen = React.useRef(false)
  const closing = React.useRef(false)
  const [theme, setTheme] = React.useState<"light" | "dark" | undefined>()
  React.useLayoutEffect(() => {
    // Only on the way from closed to open: Strict Mode runs effects twice, and by the second run focus
    // is already inside the overlay, which would make the overlay its own opener.
    if (open && !wasOpen.current) {
      opener.current = openerOf(document.activeElement)
      setTheme(portalTheme(opener.current ?? returnFocus?.current))
    }
    closing.current = !open && wasOpen.current
    wasOpen.current = open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  const giveBack = React.useCallback(() => {
    const now = document.activeElement
    if (now && now !== document.body && !content.current?.contains(now)) return
    const target = opener.current?.isConnected ? opener.current : returnFocus?.current
    target?.focus()
  }, [returnFocus])
  // On close, focus goes back at once, not on Radix's timer, which leaves it on the page body for a
  // moment. A passive effect runs after Radix has let go of its focus trap, so the move holds.
  React.useEffect(() => {
    if (!closing.current) return
    closing.current = false
    giveBack()
  }, [open, giveBack])
  // Radix's own return comes after; by then focus is back, so it only covers an overlay that unmounts
  // with its page.
  const restoreFocus = React.useCallback(
    (event: Event) => {
      event.preventDefault()
      giveBack()
    },
    [giveBack]
  )
  const themeProps: { "data-theme"?: "light" | "dark"; className?: string } = theme
    ? { "data-theme": theme, className: theme === "dark" ? "dark" : undefined }
    : {}
  return { restoreFocus, themeProps, contentRef }
}

/**
 * Radix moves focus with `focus({ preventScroll: true })` when Tab wraps from the last stop to the first, and when it
 * opens, so a stop below the fold takes focus without scrolling to it and a keyboard user is left on something they cannot
 * see (WCAG 2.2 focus not obscured, 2.4.11). Only the wrap and the opening do it: a Tab between two stops scrolls natively.
 * This scrolls the stop into view, the least that shows all of it, in every scroller it sits in, for the length of a Tab
 * press. A click that focuses a button never scrolls, which would move the button from under the pointer. Spread the props
 * on the overlay's content. Shared by Dialog and Sheet.
 */
export function useTabScrollsIntoView() {
  const tabbing = React.useRef(false)
  return {
    onKeyDownCapture: (event: React.KeyboardEvent) => {
      if (event.key === "Tab") tabbing.current = true
    },
    onKeyUp: (event: React.KeyboardEvent) => {
      if (event.key === "Tab") tabbing.current = false
    },
    onPointerDownCapture: () => {
      tabbing.current = false
    },
    onFocus: (event: React.FocusEvent) => {
      if (tabbing.current && event.target instanceof HTMLElement) event.target.scrollIntoView({ block: "nearest", inline: "nearest" })
    },
  }
}

export interface DialogProps {
  /** Shows it. The page owns the state and closes it in `onClose`. */
  open?: boolean
  /** Draws it in place, with no scrim, portal or focus trap, for a design on a canvas. */
  inline?: boolean
  /** A question with the thing and the count for a confirmation: "Delete 3 draft invoices?" */
  title: React.ReactNode
  description?: React.ReactNode
  /** The buttons: secondary then primary. A destructive confirm uses `danger-solid` and repeats the verb with the count. */
  footer?: React.ReactNode
  /** One line beside the buttons, such as what is recorded. */
  footnote?: React.ReactNode
  /** Escape, the close button and a click on the scrim call it. */
  onClose?: () => void
  /**
   * 400, 520, 720 or 1440px. 1440 is for a table or a record's detail: never wider than the screen less 24px each side,
   * never taller than the screen less 24px top and bottom, with the title, close button and footer kept in view while the
   * body scrolls. Confirmations and short forms stay 400 or 520. Full width under 640px, where it rises from the bottom.
   */
  width?: DialogWidth
  /** `false` once a form inside has changes, so a stray click cannot lose them. Escape still closes it. */
  scrimClose?: boolean
  headingLevel?: OverlayHeadingLevel
  /** Where focus goes on close when nothing had focus as it opened, such as a dialog a shortcut opened. */
  returnFocus?: React.RefObject<HTMLElement | null>
  children?: React.ReactNode
  className?: string
}

const TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'

/**
 * Where Radix would put focus as a dialog opens: the first stop that is not a link. It does so without scrolling, so
 * when that stop is below the fold (a long body that ends in its one button) focus opens out of sight. This takes the
 * first stop that shows instead, or the dialog itself when none does, and leaves Radix's choice alone when it shows.
 */
function openFocusInView(event: Event) {
  const scope = (event.currentTarget ?? event.target) as HTMLElement | null
  if (!scope?.querySelector) return
  const body = scope.querySelector<HTMLElement>("[data-slot=dialog-body]")
  const shows = (el: HTMLElement) => {
    if (el.getClientRects().length === 0) return false
    const r = el.getBoundingClientRect()
    const box = body?.contains(el) && body.scrollHeight > body.clientHeight + 1 ? body.getBoundingClientRect() : { top: 0, bottom: window.innerHeight }
    return r.top >= box.top - 1 && r.bottom <= box.bottom + 1
  }
  const stops = [...scope.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => !el.matches("a[href]") && el.getClientRects().length > 0)
  if (stops.length === 0 || shows(stops[0])) return
  event.preventDefault()
  ;(stops.find(shows) ?? scope).focus({ preventScroll: true })
}

/**
 * A wide dialog's body scrolls inside the dialog: it takes a rule above and below while it does (data-scrolls), so the
 * edge of the scroll is seen, and a body with nothing in it to focus takes a tab stop of its own, or a keyboard cannot
 * reach the rest of it, named by the dialog's title. Taken and given back as the body's size changes.
 */
function useScrollStop(body: HTMLElement | null, on: boolean) {
  React.useEffect(() => {
    if (!on || !body) return
    const sync = () => {
      const scrolls = body.scrollHeight > body.clientHeight + 1
      if (scrolls) body.setAttribute("data-scrolls", "")
      else body.removeAttribute("data-scrolls")
      // A stop with no name is read out as its whole content, which for a table is its title twice (the heading, then the
      // caption), so it is a region named by the dialog's title.
      const title = body.closest('[role="dialog"]')?.getAttribute("aria-labelledby")
      if (scrolls && !body.querySelector(TABBABLE)) {
        body.setAttribute("tabindex", "0")
        body.setAttribute("role", "region")
        if (title) body.setAttribute("aria-labelledby", title)
      } else {
        body.removeAttribute("tabindex")
        body.removeAttribute("role")
        body.removeAttribute("aria-labelledby")
      }
    }
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(body)
    if (body.firstElementChild) observer.observe(body.firstElementChild)
    return () => observer.disconnect()
  }, [body, on])
}

/** A focused decision or a short form over the page. If the action can be undone, do it and offer Undo instead. */
export const Dialog = React.forwardRef<HTMLDivElement, DialogProps>(function Dialog(
  { open = false, inline = false, title, description, footer, footnote, onClose, width = 520, scrimClose = true, headingLevel = 2, returnFocus, children, className },
  ref
) {
  const { restoreFocus, themeProps, contentRef } = useOverlayOpener(open && !inline, returnFocus)
  const overlayRef = useMergedRef<HTMLElement>(ref as React.Ref<HTMLElement>, contentRef)
  const ids = React.useId()
  const Heading = `h${headingLevel}` as const
  // The wide size caps its height at the screen less the scrim's 24px inset, and scrolls its body between the header and the footer.
  const wide = width === 1440
  const capped = wide && !inline
  const [body, setBody] = React.useState<HTMLElement | null>(null)
  useScrollStop(body, capped)
  const tabScroll = useTabScrollsIntoView()

  const rest = (
    <>
      {children !== undefined && children !== null ? (
        <div
          ref={setBody}
          data-slot="dialog-body"
          className={cn("mt-4 type-body text-text", capped && "@min-[640px]:relative @min-[640px]:border-y @min-[640px]:border-transparent @min-[640px]:data-[scrolls]:border-line @min-[640px]:-mx-2 @min-[640px]:min-h-0 @min-[640px]:flex-1 @min-[640px]:overflow-y-auto @min-[640px]:px-2 focus-visible:outline-offset-[-2px]")}
        >
          {children}
        </div>
      ) : null}
      {footer || footnote ? (
        <div data-slot="dialog-actions" className="mt-6 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3 @max-[639px]:flex-col @max-[639px]:items-stretch">
          {footnote ? <p className="min-w-0 flex-1 type-meta text-pretty text-text-muted">{footnote}</p> : null}
          {footer ? <DialogFooter className="ml-auto @max-[639px]:ml-0">{footer}</DialogFooter> : null}
        </div>
      ) : null}
    </>
  )

  if (inline) {
    return (
      <div className="@container w-full">
        <div
          ref={ref}
          role="dialog"
          aria-labelledby={`${ids}-title`}
          aria-describedby={description ? `${ids}-description` : undefined}
          data-slot="dialog-content"
          data-placement="center"
          data-inline=""
          className={cn(dialogPanelClass, "min-w-0", WIDTH[width], className)}
        >
          <DialogHeader className="pr-10">
            <Heading id={`${ids}-title`} data-slot="dialog-title" className={dialogTitleClass}>
              {title}
            </Heading>
            {description ? (
              <p id={`${ids}-description`} data-slot="dialog-description" className={dialogDescriptionClass}>
                {description}
              </p>
            ) : null}
          </DialogHeader>
          {rest}
          <ButtonBase variant="ghost" size="icon-sm" aria-label="Close" className={dialogCloseClass} onClick={onClose}>
            <Icon name="X" />
          </ButtonBase>
        </div>
      </div>
    )
  }

  return (
    <DialogRoot open={open} onOpenChange={(next) => (next ? undefined : onClose?.())}>
      <DialogContent
        ref={overlayRef}
        className={cn("min-w-0", WIDTH[width], capped && "@min-[640px]:max-h-[calc(100dvh-var(--space-12))]", className)}
        overlayProps={themeProps}
        onCloseAutoFocus={restoreFocus}
        onOpenAutoFocus={openFocusInView}
        {...tabScroll}
        onPointerDownOutside={scrimClose ? undefined : (event) => event.preventDefault()}
      >
        <DialogHeader className="pr-10">
          <DialogTitle asChild>
            <Heading>{title}</Heading>
          </DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        {rest}
      </DialogContent>
    </DialogRoot>
  )
})
