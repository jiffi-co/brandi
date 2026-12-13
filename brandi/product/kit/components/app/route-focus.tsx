"use client"

import { usePathname } from "next/navigation"
import * as React from "react"

/**
 * After a client navigation, focus moves to the page's main region, so keyboard and screen-reader
 * users start at the top of the new page. Next.js does not move focus itself. It moves only when the path
 * has changed from the one the page loaded on (or last moved to): never on the first load, where React
 * StrictMode in development runs the effect twice and a "first render" flag let the second run through.
 * Needs <main id="main" tabIndex={-1}> in the shell and every full-page state; render it inside Suspense.
 */
export function RouteFocus() {
  const pathname = usePathname()
  const last = React.useRef(pathname)
  React.useEffect(() => {
    if (last.current === pathname) return
    last.current = pathname
    document.getElementById("main")?.focus({ preventScroll: false })
  }, [pathname])
  return null
}
