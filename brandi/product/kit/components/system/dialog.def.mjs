// Dialog's one definition: its README, its preview board and its scripted checks all come from here.

// An overlay is ready for keys once it has finished opening. Radix registers a layer's Escape and focus
// handling in effects that run a beat after it shows, and on a busy machine a key sent in between
// reaches the layer beneath, so a check waits for the opening animation and two frames first.
const ready = async (locator) => {
  await locator.waitFor()
  await locator.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => null))))
  await locator.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
}

// The board builds its footers in script, as a canvas board does, through the bundle's own exports,
// named through NS.: on the canvas a board's parent frame is another origin, and walking window's
// properties to find the bundle reads that parent and throws.
const ns = `{ Button: NS.Button }`

// Waits for an element's animations to finish, so a measurement sees where it comes to rest.
const settled = (locator) => locator.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => null))))
const focusIs = (page, id) => page.waitForFunction((want) => document.activeElement?.id === want, id, { timeout: 5000 }).then(() => true, () => false)
const luminance = (rgb) => {
  const [r, g, b] = (rgb.match(/[\d.]+/g) ?? []).map(Number)
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
}

// A table's worth of rows and a long record, as plain markup, for the wide dialog's examples.
const tableRows = (count) => Array.from({ length: count }, (_, i) => `<div style="display: grid; grid-template-columns: repeat(6, 1fr); gap: 16px;"><span>Invoice ${1000 + i}</span><span>Paid</span><span>[Northside Dental]</span><span>$${400 + i * 7}.00</span><span>12 Mar 2026</span><button type="button" style="justify-self: start; font: inherit;">Open ${1000 + i}</button></div>`).join("")
// A record whose only action sits at the end of a long body: the first thing Tab can reach is below the fold.
const lateRecord = `${Array.from({ length: 40 }, (_, i) => `<p style="margin: 0;">Line ${i + 1} of a long record, read before its one action.</p>`).join("")}<button type="button" style="justify-self: start; font: inherit;">Open the full record</button>`
const longRecord = Array.from({ length: 40 }, (_, i) => `<p style="margin: 0;">Note ${i + 1}, a line of the record that scrolls inside the body.</p>`).join("")

export default {
  name: "Dialog",
  group: "Overlays",
  job: "A focused decision or a short form over the page.",
  status: "proven",
  props: [
    { name: "open", type: "boolean", default: "false", doc: "Shows it. The page owns the state and closes it in onClose." },
    { name: "inline", type: "boolean", default: "false", doc: "Draws it in place, with no scrim, portal or focus trap, for a design on a canvas." },
    { name: "title", type: "ReactNode", doc: "For a confirmation, a question with the thing and the count: Delete 3 draft invoices?" },
    { name: "description", type: "ReactNode", doc: "One or two sentences under the title: what happens, and to what." },
    { name: "footer", type: "ReactNode", doc: "The buttons, secondary then primary. On a canvas, built in the board's script." },
    { name: "footnote", type: "ReactNode", doc: "One line beside the buttons, such as what is recorded." },
    { name: "onClose", type: "() => void", doc: "Escape, the close button and a click on the scrim call it." },
    { name: "width", type: "400 | 520 | 720 | 1440", default: "520", doc: "Its widest. 1440 is for a table or a record's detail: it never runs wider than the screen less 24px each side, is never taller than the screen less 24px top and bottom, and keeps its title, close button and footer in view while the body scrolls. Full width under 640px, where it rises from the bottom." },
    { name: "scrimClose", type: "boolean", default: "true", doc: "false once a form inside has changes, so a stray click cannot lose them. Escape still closes it." },
    { name: "headingLevel", type: "2 | 3 | 4", default: "2", doc: "The title's heading level, so no page or board skips one." },
    { name: "returnFocus", type: "RefObject<HTMLElement>", doc: "Where focus goes on close when nothing had focus as it opened, such as a dialog a shortcut opened." },
    { name: "children", type: "ReactNode", doc: "The body: up to five fields, or the before and after of a change." },
  ],
  notes: {
    Behaviour: [
      "Focus moves to the first control inside that shows, and stays there: Tab and Shift Tab wrap within the dialog, and a stop below the fold, the one a wrap lands on included, is scrolled into view, never left under the header or footer or off the screen.",
      "Escape, the close button and a click on the scrim cancel it. Focus goes back to what opened it, or to returnFocus when nothing had focus, unless something else has taken focus by then.",
      "Escape closes only the top layer: a menu inside the dialog closes first, then the dialog.",
      "It fades in and closes at once: an exit animation would keep it live, and swallow an Escape meant for the layer beneath. Focus is back on the opener the moment it closes, and a dialog opened from a menu's action hands focus to the menu's trigger.",
      "It opens in a portal above everything, and copies the theme of the place it opened from where that differs from the page's. Drawn inline for a design, it has no live layer at all.",
    ],
    Layout: [
      "Centred over the scrim on a wide screen. Under 640px of screen it rises from the bottom, full width, with its buttons stacked full width in reading order and clear of the phone's safe area.",
      "Drawn in place, it measures its container instead, so a phone-width board shows the phone form.",
      "At 1440 it is up to 1440px wide and never wider than the screen less 24px each side, and no taller than the screen less 24px top and bottom. The title, the close button and the footer stay on screen while the body scrolls between them, and the body takes a rule above and below it while it scrolls, so the edge of the scroll is seen, and a body with nothing to focus takes a tab stop once it scrolls, named by the dialog's title, so the keyboard can reach the rest. Under 640px it is the same sheet from the bottom as the others.",
      "No dialog is wider than the screen: a long line in its body (a query in an open disclosure, say) scrolls inside the dialog instead of widening it.",
    ],
    Copy: [
      "The primary repeats the verb with the count: Delete 3 invoices. Never OK or Yes.",
      "The secondary says what staying means: Cancel, or Keep editing.",
    ],
    Rules: [
      "It is the heaviest feedback there is, so it comes last: if the action can be undone, do it and offer Undo instead.",
      "A destructive confirm uses danger-solid. A change to a customer's account shows the before and after, and says what is recorded.",
      "Up to five fields fit a dialog; longer edits take a Sheet or a page. Never a dialog on a dialog.",
      "Width 1440 is for a table or a record's detail. Confirmations and short forms stay 400 or 520. Put the table's own scroll inside the body, and pin its first column when it still runs wider than the dialog.",
    ],
    Review: ["It neither trapped nor returned focus (round 1).", "The starter's backdrop blur came out (round 4).", "A table in a 720px dialog was cut off on a 2300px screen, so there was nowhere wide enough to open rows (width 1440)."],
  },
  frame: { width: 960, height: 960 },
  examples: [
    {
      id: "confirm",
      title: "A confirmation",
      markup: `<x-import component-from-global-scope="NS.Dialog" inline="{{yes}}" heading-level="{{h3}}" width="{{w400}}" title="Delete 3 draft invoices?" description="[Invoice 1042], [Invoice 1043] and [Invoice 1044] go for good. None of them has been sent." footer="{{ui.deleteFooter}}"></x-import>`,
      vals: { yes: true, h3: 3, w400: 400 },
    },
    {
      id: "change",
      title: "A change to an account, with what is recorded",
      markup: `<x-import component-from-global-scope="NS.Dialog" inline="{{yes}}" heading-level="{{h3}}" title="Change the billing email?" description="Invoices for [Northside Dental] go to the new address from the next run." footnote="The change is recorded in the client's history." footer="{{ui.changeFooter}}">
<dl style="margin: 0; display: grid; grid-template-columns: max-content 1fr; gap: 8px 24px;">
<dt style="color: var(--text-muted);">Now</dt><dd style="margin: 0; color: var(--text-strong);">[accounts@northside.example]</dd>
<dt style="color: var(--text-muted);">From the next run</dt><dd style="margin: 0; color: var(--text-strong);">[billing@northside.example]</dd>
</dl>
</x-import>`,
    },
    {
      id: "phone",
      title: "On a phone",
      width: 375,
      markup: `<x-import component-from-global-scope="NS.Dialog" inline="{{yes}}" heading-level="{{h3}}" title="Discard your changes?" description="Your edits to [Invoice 1042] have not been saved." footer="{{ui.discardFooter}}"></x-import>`,
    },
    {
      id: "wide",
      title: "A wide dialog for a table, with its action in the footer",
      width: 1440,
      markup: `<x-import component-from-global-scope="NS.Dialog" inline="{{yes}}" heading-level="{{h3}}" width="{{w1440}}" title="Invoices for [Northside Dental]" description="Every invoice behind the 12 March total." footer="{{ui.wideFooter}}"><div style="display: grid; gap: 12px;">${tableRows(8)}</div></x-import>`,
      vals: { yes: true, h3: 3, w1440: 1440 },
    },
    {
      id: "wide-live",
      title: "Open a wide one",
      markup: `<x-import component-from-global-scope="NS.Button" id="dialog-rows-button" icon="Table2" on-click="{{openWide}}">Show the rows</x-import>
<x-import component-from-global-scope="NS.Dialog" open="{{wide}}" on-close="{{closeWide}}" width="{{w1440}}" title="Invoices for [Northside Dental]" description="Every invoice behind the 12 March total." footer="{{ui.wideFooter}}"><div style="display: grid; gap: 12px;"><x-import component-from-global-scope="NS.Accordion" items="{{ui.sqlItems}}" default-open="{{sqlOpen}}"></x-import>${tableRows(40)}</div><span style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0);">End of the rows</span></x-import>
<x-import component-from-global-scope="NS.Button" icon="Pencil" on-click="{{openTall}}">Show the long note</x-import>
<x-import component-from-global-scope="NS.Dialog" open="{{tall}}" on-close="{{closeTall}}" width="{{w1440}}" title="A record with a long note" footer="{{ui.tallFooter}}"><div style="display: grid; gap: 12px;">${longRecord}</div></x-import>
<x-import component-from-global-scope="NS.Button" icon="ArrowDown" on-click="{{openLate}}">Show the record with a late action</x-import>
<x-import component-from-global-scope="NS.Dialog" open="{{late}}" on-close="{{closeLate}}" width="{{w1440}}" title="A record with its action at the end" footer="{{ui.lateFooter}}"><div style="display: grid; gap: 12px;">${lateRecord}</div></x-import>`,
      vals: { w1440: 1440, sqlOpen: ["sql"] },
    },
    {
      id: "live",
      title: "Open one",
      markup: `<x-import component-from-global-scope="NS.Button" id="dialog-share-button" icon="Share2" on-click="{{openShare}}">Share [Invoice 1042]</x-import>
<x-import component-from-global-scope="NS.Button" icon="Pencil" on-click="{{openEdit}}">Edit the reference</x-import>
<x-import component-from-global-scope="NS.Button" variant="ghost" icon="Keyboard" on-click="{{openBlind}}">Show shortcuts</x-import>
<x-import component-from-global-scope="NS.Dialog" open="{{share}}" on-close="{{closeShare}}" title="Share [Invoice 1042]" description="Anyone with the link can view the invoice and pay it." footer="{{ui.shareFooter}}">
<div style="display: flex; align-items: center; gap: 12px; padding: 4px 4px 4px 12px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface-subtle);">
<span style="flex: 1; min-width: 0; overflow-wrap: anywhere; color: var(--text-strong);">[pay.example/i/1042]</span>
<x-import component-from-global-scope="NS.Menu" label="Link options" items="{{linkItems}}"></x-import>
</div>
</x-import>
<x-import component-from-global-scope="NS.Dialog" open="{{edit}}" on-close="{{closeEdit}}" scrim-close="{{no}}" title="Edit the reference" description="Clients see the reference on the invoice and in their bank." footer="{{ui.editFooter}}">
<input aria-label="Reference" value="[INV-1042-MARCH]" style="box-sizing: border-box; width: 100%; height: 36px; padding: 0 12px; border: 1px solid var(--line-control); border-radius: var(--radius-control); background: var(--surface); color: var(--text-strong); font: inherit;">
</x-import>
<x-import component-from-global-scope="NS.Dialog" open="{{blind}}" on-close="{{closeBlind}}" return-focus="{{returnTarget}}" width="{{w400}}" title="Keyboard shortcuts" description="Press ? anywhere to see these again." footer="{{ui.blindFooter}}"></x-import>`,
      vals: {
        no: false,
        linkItems: [
          { label: "Copy link", icon: "Copy", shortcut: "C" },
          { label: "Email the link", icon: "Mail" },
          "separator",
          { label: "Turn off the link", icon: "Ban", danger: true },
        ],
      },
    },
  ],
  state: { share: false, edit: false, blind: false, wide: false, tall: false, late: false },
  logic: `ui: (() => {
    const A = ${ns};
    const h = React.createElement;
    const F = React.Fragment;
    return {
      deleteFooter: h(F, null, h(A.Button, null, "Cancel"), h(A.Button, { variant: "danger-solid" }, "Delete 3 invoices")),
      changeFooter: h(F, null, h(A.Button, null, "Cancel"), h(A.Button, { variant: "primary" }, "Change email")),
      discardFooter: h(F, null, h(A.Button, null, "Keep editing"), h(A.Button, { variant: "danger-solid" }, "Discard changes")),
      shareFooter: h(A.Button, { variant: "primary", onClick: () => self.setState({ share: false }) }, "Done"),
      editFooter: h(F, null, h(A.Button, { onClick: () => self.setState({ edit: false }) }, "Cancel"), h(A.Button, { variant: "primary", onClick: () => self.setState({ edit: false }) }, "Save reference")),
      blindFooter: h(A.Button, { variant: "primary", onClick: () => self.setState({ blind: false }) }, "Done"),
      wideFooter: h(F, null, h(A.Button, { icon: "Download" }, "Download CSV"), h(A.Button, { variant: "primary", onClick: () => self.setState({ wide: false }) }, "Done")),
      sqlItems: [{ id: "sql", title: "SQL", content: h("pre", { style: { margin: 0, overflowX: "auto" } }, h("code", null, "select * from invoices where customer = '[Northside Dental]' and status = 'paid' and issued_on between '2026-03-01' and '2026-03-31' order by issued_on, number")) }],
      tallFooter: h(A.Button, { variant: "primary", onClick: () => self.setState({ tall: false }) }, "Done"),
      lateFooter: h(A.Button, { variant: "primary", onClick: () => self.setState({ late: false }) }, "Done"),
    };
  })(),
  share: self.state.share,
  edit: self.state.edit,
  blind: self.state.blind,
  wide: self.state.wide,
  tall: self.state.tall,
  late: self.state.late,
  openWide: () => self.setState({ wide: true }),
  closeWide: () => self.setState({ wide: false }),
  openTall: () => self.setState({ tall: true }),
  closeTall: () => self.setState({ tall: false }),
  openLate: () => self.setState({ late: true }),
  closeLate: () => self.setState({ late: false }),
  openShare: () => self.setState({ share: true }),
  closeShare: () => self.setState({ share: false }),
  openEdit: () => self.setState({ edit: true }),
  closeEdit: () => self.setState({ edit: false }),
  openBlind: () => { if (document.activeElement) document.activeElement.blur(); self.setState({ blind: true }); },
  closeBlind: () => self.setState({ blind: false }),
  returnTarget: { get current() { return document.getElementById("dialog-share-button"); } }`,
  checks: [
    {
      name: "Focus moves into the dialog, and Tab and Shift Tab wrap inside it",
      example: "live",
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Share [Invoice 1042]" }).focus()
        await page.keyboard.press("Enter")
        const dialog = page.getByRole("dialog", { name: "Share [Invoice 1042]" })
        await ready(dialog)
        const inside = () => dialog.evaluate((d) => d.contains(document.activeElement))
        expect(await inside(), "focus moved into the dialog")
        const stops = await dialog.evaluate((d) => d.querySelectorAll("button, [href], input").length)
        for (let i = 0; i <= stops; i++) {
          await page.keyboard.press("Tab")
          expect(await inside(), `focus is still inside after Tab ${i + 1}`)
        }
        for (let i = 0; i <= stops; i++) {
          await page.keyboard.press("Shift+Tab")
          expect(await inside(), `focus is still inside after Shift Tab ${i + 1}`)
        }
      },
    },
    {
      name: "Escape closes a menu inside the dialog first, then the dialog: nothing swallows the second Escape",
      example: "live",
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Share [Invoice 1042]" }).focus()
        await page.keyboard.press("Enter")
        const dialog = page.getByRole("dialog", { name: "Share [Invoice 1042]" })
        await ready(dialog)
        const trigger = dialog.getByRole("button", { name: "Link options" })
        await trigger.focus()
        await page.keyboard.press("Enter")
        const menu = page.getByRole("menu")
        await ready(menu)
        await page.keyboard.press("Escape")
        expect.equal(await menu.count(), 0, "the menu is gone straight away")
        expect(await trigger.evaluate((el) => el === document.activeElement), "focus is already back on the menu's trigger")
        expect(await dialog.waitFor({ state: "visible", timeout: 5000 }).then(() => true, () => false), "the dialog stays open")
        // A frame later, as a quick second press would come: no fading layer is left to swallow it.
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
        await page.keyboard.press("Escape")
        expect.equal(await page.locator("[data-slot=dialog-overlay]").count(), 0, "the second Escape closed the dialog straight away")
        expect.equal(await page.evaluate(() => document.activeElement?.id), "dialog-share-button", "focus is on the opener")
      },
    },
    {
      name: "Focus returns to the button that opened it",
      example: "live",
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Share [Invoice 1042]" }).focus()
        await page.keyboard.press("Enter")
        const dialog = page.getByRole("dialog", { name: "Share [Invoice 1042]" })
        await ready(dialog)
        await page.keyboard.press("Escape")
        await dialog.waitFor({ state: "hidden" })
        expect(await focusIs(page, "dialog-share-button"), "focus is back on Share [Invoice 1042]")
      },
    },
    {
      name: "Focus goes to the return target when nothing had focus as it opened",
      example: "live",
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Show shortcuts" }).click()
        const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" })
        await ready(dialog)
        expect(await dialog.evaluate((d) => d.contains(document.activeElement)), "focus moved into the dialog")
        await page.keyboard.press("Escape")
        await dialog.waitFor({ state: "hidden" })
        expect(await focusIs(page, "dialog-share-button"), "focus went to the return target, never the page body")
      },
    },
    {
      name: "A click on the scrim closes it, unless a form inside has changes",
      example: "live",
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Share [Invoice 1042]" }).click()
        const share = page.getByRole("dialog", { name: "Share [Invoice 1042]" })
        await ready(share)
        await settled(share)
        await page.mouse.click(8, 8)
        await share.waitFor({ state: "hidden" })
        expect(await focusIs(page, "dialog-share-button"), "focus is back on the opener after the scrim closed it")
        await scope.getByRole("button", { name: "Edit the reference" }).click()
        const edit = page.getByRole("dialog", { name: "Edit the reference" })
        await ready(edit)
        await settled(edit)
        await page.mouse.click(8, 8)
        await page.waitForTimeout(400)
        expect(await edit.isVisible(), "scrimClose false keeps it open")
      },
    },
    {
      name: "On a phone it rises from the bottom, full width, buttons stacked in reading order clear of the safe area",
      example: "live",
      touch: true,
      viewport: { width: 390, height: 844 },
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Edit the reference" }).click()
        const dialog = page.getByRole("dialog", { name: "Edit the reference" })
        await ready(dialog)
        await settled(dialog)
        const box = await dialog.boundingBox()
        expect(Math.abs(box.y + box.height - 844) <= 1, `it sits on the bottom edge (bottom at ${box.y + box.height})`)
        expect(Math.abs(box.width - 390) <= 1, `it is full width (${box.width}px)`)
        const buttons = await dialog.locator("[data-slot=dialog-footer] button").all()
        expect.equal(buttons.length, 2, "two footer buttons")
        const [a, b] = await Promise.all(buttons.map((el) => el.boundingBox()))
        expect.equal(await buttons[0].textContent(), "Cancel", "the first in reading order comes first")
        expect(b.y > a.y && Math.abs(a.x - b.x) < 1 && Math.abs(a.width - b.width) < 1, "they stack, one above the other, the same width")
        expect.atLeast(a.width, 390 - 48 - 1, "each button fills the width inside the padding")
        expect.atLeast(a.height, 44, "touch height")
        const padding = await dialog.evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom))
        expect.atLeast(padding, 24, "padding under the buttons")
      },
    },
    {
      name: "The scrim has no backdrop blur (round 4)",
      example: "live",
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Share [Invoice 1042]" }).click()
        await ready(page.getByRole("dialog", { name: "Share [Invoice 1042]" }))
        const blur = await page.locator("[data-slot=dialog-overlay]").evaluate((el) => getComputedStyle(el).backdropFilter)
        expect.equal(blur, "none", "backdrop-filter on the scrim")
      },
    },
    {
      name: "The open dialog takes the theme of the page it opened from",
      example: "live",
      themes: ["light", "dark"],
      async run({ page, scope, expect, theme }) {
        await scope.getByRole("button", { name: "Share [Invoice 1042]" }).click()
        const dialog = page.getByRole("dialog", { name: "Share [Invoice 1042]" })
        await ready(dialog)
        const l = luminance(await dialog.evaluate((el) => getComputedStyle(el).backgroundColor))
        expect(theme === "dark" ? l < 0.25 : l > 0.85, `the dialog's surface is ${theme} (luminance ${l.toFixed(2)})`)
      },
    },
    {
      name: "Escape closes it at once, and focus is on the opener the moment it closes",
      example: "live",
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Share [Invoice 1042]" }).focus()
        await page.keyboard.press("Enter")
        const dialog = page.getByRole("dialog", { name: "Share [Invoice 1042]" })
        await ready(dialog)
        await page.keyboard.press("Escape")
        expect.equal(await page.locator("[data-slot=dialog-overlay]").count(), 0, "the dialog and its scrim are gone straight away, with no exit animation")
        expect.equal(await page.evaluate(() => document.activeElement?.id), "dialog-share-button", "focus is already on the opener, never the page body")
      },
    },
    {
      name: "A dialog drawn inline for a design takes no Escape and adds no tab stop",
      example: "confirm",
      async run({ page, expect }) {
        expect.equal(await page.locator("[data-radix-focus-guard]").count(), 0, "no focus guards on the page")
        await page.evaluate(() => {
          window.__escape = "not pressed"
          document.addEventListener("keydown", (e) => { if (e.key === "Escape") window.__escape = e.defaultPrevented ? "swallowed" : "free" })
        })
        await page.keyboard.press("Escape")
        expect.equal(await page.evaluate(() => window.__escape), "free", "Escape reaches the page")
      },
    },
    {
      name: "Switching the page's theme while it is open switches the dialog too",
      example: "live",
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Share [Invoice 1042]" }).click()
        const dialog = page.getByRole("dialog", { name: "Share [Invoice 1042]" })
        await ready(dialog)
        await page.evaluate(() => {
          document.documentElement.dataset.theme = "dark"
          document.documentElement.classList.add("dark")
        })
        const l = luminance(await dialog.evaluate((el) => getComputedStyle(el).backgroundColor))
        expect(l < 0.25, `the open dialog followed the page to dark (luminance ${l.toFixed(2)})`)
      },
    },
    {
      name: "The close button is 32px, 40px on a touch screen",
      example: "confirm",
      async run({ scope, expect }) {
        const box = await scope.getByRole("button", { name: "Close" }).boundingBox()
        expect.equal(Math.round(box.height), 32, "close button height")
      },
    },
    {
      name: "On a touch screen the close button and the footer buttons are 40px at least",
      example: "confirm",
      touch: true,
      async run({ scope, expect }) {
        for (const button of await scope.getByRole("button").all()) expect.atLeast((await button.boundingBox()).height, 40, `${await button.textContent() || "Close"} height`)
      },
    },
    {
      name: "A wide dialog is up to 1440px wide, and on a narrower screen stops 24px short of each edge",
      example: "wide-live",
      viewport: { width: 1800, height: 900 },
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Show the rows" }).click()
        const dialog = page.getByRole("dialog", { name: "Invoices for [Northside Dental]" })
        await ready(dialog)
        await settled(dialog)
        const box = await dialog.boundingBox()
        expect(Math.abs(box.width - 1440) <= 1, `on a wide screen it is 1440px (${box.width}px)`)
        expect(Math.abs(box.x - (1800 - box.width) / 2) <= 1, "centred")
        await page.setViewportSize({ width: 1100, height: 900 })
        await page.waitForFunction(() => document.querySelector("[role=dialog]").getBoundingClientRect().width < 1100)
        const narrow = await dialog.boundingBox()
        expect(Math.abs(narrow.x - 24) <= 1 && Math.abs(narrow.width - (1100 - 48)) <= 1, `at 1100px it runs 24px in from each edge (x ${narrow.x}, ${narrow.width}px wide)`)
      },
    },
    {
      name: "A wide dialog is never taller than the screen less 24px top and bottom, and its title, close button and footer stay on screen while the body scrolls",
      example: "wide-live",
      viewport: { width: 1440, height: 700 },
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Show the rows" }).click()
        const dialog = page.getByRole("dialog", { name: "Invoices for [Northside Dental]" })
        await ready(dialog)
        await settled(dialog)
        const box = await dialog.boundingBox()
        expect(box.height <= 700 - 48 + 1, `it is no taller than the screen less 48px (${box.height}px)`)
        expect(box.y >= 23 && box.y + box.height <= 700 - 23, `it sits inside the 24px inset (top ${box.y}, bottom ${box.y + box.height})`)
        const body = dialog.locator("[data-slot=dialog-body]")
        const scrolls = await body.evaluate((el) => el.scrollHeight > el.clientHeight + 1 && ["auto", "scroll"].includes(getComputedStyle(el).overflowY))
        expect(scrolls, "the body scrolls inside the dialog")
        const marks = () => Promise.all([dialog.getByRole("heading", { level: 2 }).boundingBox(), dialog.getByRole("button", { name: "Close" }).boundingBox(), dialog.getByRole("button", { name: "Download CSV" }).boundingBox()])
        const before = await marks()
        await body.evaluate((el) => { el.scrollTop = el.scrollHeight })
        const after = await marks()
        expect(after.every((m, i) => Math.abs(m.y - before[i].y) < 1), "the title, close button and CSV button have not moved")
        expect(after.every((m) => m.y >= 0 && m.y + m.height <= 700), "all three are on screen with the body scrolled to its end")
        const spill = await dialog.evaluate((el) => { const overlay = el.closest("[data-slot=dialog-overlay]"); return overlay.scrollHeight - overlay.clientHeight })
        expect(spill <= 1, `the screen does not scroll behind the dialog, so a hidden or absolutely placed part of the body cannot carry the title off it (${spill}px of scroll)`)
        const last = await body.evaluate((el) => { const kids = el.firstElementChild.lastElementChild.getBoundingClientRect(); const own = el.getBoundingClientRect(); return kids.bottom <= own.bottom + 1 })
        expect(last, "the last row can be scrolled into view")
      },
    },
    {
      name: "A wide dialog's body is ruled off from the header and footer while it scrolls, and not when it does not",
      example: "wide-live",
      viewport: { width: 1440, height: 700 },
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Show the rows" }).click()
        const dialog = page.getByRole("dialog", { name: "Invoices for [Northside Dental]" })
        await ready(dialog)
        await settled(dialog)
        const body = dialog.locator("[data-slot=dialog-body]")
        const rules = () => body.evaluate((el) => { const c = getComputedStyle(el); return { top: c.borderTopWidth, bottom: c.borderBottomWidth, topColour: c.borderTopColor, bottomColour: c.borderBottomColor } })
        const clear = "rgba(0, 0, 0, 0)"
        const on = await rules()
        expect(on.top === "1px" && on.bottom === "1px" && on.topColour !== clear && on.bottomColour !== clear, `a body that scrolls has a rule above and below it (${JSON.stringify(on)})`)
        await page.setViewportSize({ width: 1440, height: 2400 })
        await page.waitForFunction(() => getComputedStyle(document.querySelector("[role=dialog][data-state=open] [data-slot=dialog-body]")).borderTopColor === "rgba(0, 0, 0, 0)")
        const off = await rules()
        expect(off.topColour === clear && off.bottomColour === clear, `a body that fits has none (${JSON.stringify(off)})`)
      },
    },
    {
      name: "Tabbing down a long wide dialog never leaves the focused row under the header or footer",
      example: "wide-live",
      viewport: { width: 1440, height: 600 },
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Show the rows" }).click()
        const dialog = page.getByRole("dialog", { name: "Invoices for [Northside Dental]" })
        await ready(dialog)
        await settled(dialog)
        const header = dialog.getByRole("heading", { level: 2 })
        const footer = dialog.getByRole("button", { name: "Download CSV" })
        let reached = false
        for (let i = 0; i < 70 && !reached; i++) {
          await page.keyboard.press("Tab")
          const hit = await page.evaluate(() => {
            const el = document.activeElement
            if (!el || !el.closest("[data-slot=dialog-body]")) return null
            const r = el.getBoundingClientRect()
            return { text: el.textContent, top: r.top, bottom: r.bottom }
          })
          if (!hit) continue
          const head = await header.boundingBox()
          const foot = await footer.boundingBox()
          expect(hit.top >= head.y + head.height - 1, `the focused "${hit.text}" is not under the header (top ${hit.top}, header bottom ${head.y + head.height})`)
          expect(hit.bottom <= foot.y + 1, `the focused "${hit.text}" is not under the footer (bottom ${hit.bottom}, footer top ${foot.y})`)
          reached = hit.text === "Open 1039"
        }
        expect(reached, "Tab reached the last row")
      },
    },
    {
      name: "Tab and Shift Tab, from the opening focus and across the wrap from the last stop to the first, never leave focus below the fold or under the header or footer",
      example: "wide-live",
      viewport: { width: 1440, height: 600 },
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Show the record with a late action" }).click()
        const dialog = page.getByRole("dialog", { name: "A record with its action at the end" })
        await ready(dialog)
        await settled(dialog)
        // Where focus is, and whether all of it shows: inside the body's box when it is in the body (the header and
        // footer sit outside it), on the screen otherwise. Read after a frame, so a scroll the browser has queued is in.
        const stop = () => page.evaluate(async () => {
          await new Promise((done) => requestAnimationFrame(done))
          const el = document.activeElement
          const body = document.querySelector("[role=dialog][data-state=open] [data-slot=dialog-body]")
          const r = el.getBoundingClientRect()
          const box = el !== body && body.contains(el) ? body.getBoundingClientRect() : { top: 0, bottom: innerHeight }
          return { name: el.getAttribute("aria-label") || el.textContent.trim().slice(0, 30), shows: r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5, top: Math.round(r.top), bottom: Math.round(r.bottom), box: [Math.round(box.top), Math.round(box.bottom)], inBody: el !== body && body.contains(el) }
        })
        const opening = await stop()
        expect(opening.shows, `the opening focus, "${opening.name}", is in view (${JSON.stringify(opening)})`)
        const seen = new Set()
        // Forward past the last stop: the wrap from the close button to the first stop in the body.
        for (let i = 0; i < 4; i++) {
          await page.keyboard.press("Tab")
          const at = await stop()
          seen.add(at.name)
          // At the last stop, the reader scrolls the body back to its top with the wheel: the wrap that follows has to scroll down to the first stop again.
          if (at.name === "Close") await page.evaluate(() => { document.querySelector("[role=dialog][data-state=open] [data-slot=dialog-body]").scrollTop = 0 })
          expect(at.shows, `Tab ${i + 1}: "${at.name}" is fully in view (${JSON.stringify(at)})`)
        }
        expect(seen.has("Open the full record"), `Tab reached the action at the end of the body (reached: ${[...seen].join(", ")})`)
        // Back across the wrap, from the first stop in the body to the close button.
        for (let i = 0; i < 4; i++) {
          await page.keyboard.press("Shift+Tab")
          const at = await stop()
          expect(at.shows, `Shift Tab ${i + 1}: "${at.name}" is fully in view (${JSON.stringify(at)})`)
        }
      },
    },
    {
      name: "A wide dialog's body with nothing to focus takes a tab stop once it scrolls, so a keyboard can scroll it",
      example: "wide-live",
      viewport: { width: 1440, height: 700 },
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Show the long note" }).click()
        const dialog = page.getByRole("dialog", { name: "A record with a long note" })
        await ready(dialog)
        await settled(dialog)
        const body = dialog.locator("[data-slot=dialog-body]")
        await page.waitForFunction(() => document.querySelector("[role=dialog][data-state=open] [data-slot=dialog-body]")?.tabIndex === 0)
        const named = await body.evaluate((el) => { const id = el.getAttribute("aria-labelledby"); return { role: el.getAttribute("role"), name: id ? document.getElementById(id)?.textContent : null } })
        expect(named.role === "region" && named.name === "A record with a long note", `the stop is a region named by the dialog's title, so it is not read out as its whole content (${JSON.stringify(named)})`)
        await body.focus()
        await page.keyboard.press("PageDown")
        const moved = await page.waitForFunction(() => document.querySelector("[role=dialog][data-state=open] [data-slot=dialog-body]").scrollTop > 0, null, { timeout: 3000 }).then(() => true, () => false)
        expect(moved, "PageDown scrolls the body")
        await page.setViewportSize({ width: 1440, height: 1800 })
        await page.waitForFunction(() => { const b = document.querySelector("[role=dialog][data-state=open] [data-slot=dialog-body]"); return b?.getAttribute("tabindex") === null && b.getAttribute("role") === null && b.getAttribute("aria-labelledby") === null })
      },
    },
    {
      name: "On a phone a wide dialog rises from the bottom, full width, as the others do",
      example: "wide-live",
      touch: true,
      viewport: { width: 390, height: 844 },
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Show the rows" }).click()
        const dialog = page.getByRole("dialog", { name: "Invoices for [Northside Dental]" })
        await ready(dialog)
        await settled(dialog)
        const box = await dialog.boundingBox()
        expect(Math.abs(box.width - 390) <= 1, `it is full width (${box.width}px)`)
        const reach = await dialog.evaluate(async (el) => {
          const overlay = el.closest("[data-slot=dialog-overlay]") ?? el.parentElement.parentElement
          overlay.scrollTop = overlay.scrollHeight
          await new Promise((done) => requestAnimationFrame(done))
          return Math.round(el.getBoundingClientRect().bottom)
        })
        expect(Math.abs(reach - 844) <= 1, `scrolled to its end, it sits on the bottom edge (bottom at ${reach})`)
        const maxHeight = await dialog.evaluate((el) => getComputedStyle(el).maxHeight)
        expect.equal(maxHeight, "none", "the phone form has no height cap, as the others have none")
      },
    },
    {
      name: "No dialog is wider than the screen: a long line in its body scrolls inside it rather than widening it",
      example: "wide-live",
      viewport: { width: 390, height: 844 },
      async run({ page, scope, expect }) {
        await scope.getByRole("button", { name: "Show the rows" }).click()
        const dialog = page.getByRole("dialog", { name: "Invoices for [Northside Dental]" })
        await ready(dialog)
        await settled(dialog)
        const box = await dialog.boundingBox()
        expect(box.width <= 391, `it is no wider than the 390px screen (${box.width}px)`)
        expect(box.x >= -1, `and starts on screen (x ${box.x})`)
      },
    },
    {
      name: "headingLevel sets the title's level",
      example: "confirm",
      async run({ scope, expect }) {
        expect.equal(await scope.locator("h3", { hasText: "Delete 3 draft invoices?" }).count(), 1, "the title is an h3")
        expect.equal(await scope.getByRole("dialog", { name: "Delete 3 draft invoices?" }).count(), 1, "the dialog is named by its title")
      },
    },
  ],
}
