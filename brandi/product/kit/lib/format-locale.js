// The market's locale and currency. `brandi product starter` writes this file from the system.
export const LOCALE = "en-AU"
export const CURRENCY = "AUD"
// How a currency figure is written: "symbol" ($, and the locale's own for other currencies), "narrowSymbol", "code" (AUD 1,234) or "regional" (A$, US$).
export const CURRENCY_DISPLAY = "symbol"
// How a time is written: minutes after a ":" or a ".", minutes on the hour kept or dropped, a space before am or pm or not.
export const TIME = { minutes: ":", onTheHour: "keep", space: true }
