/**
 * Turns events that arrive together into one refresh (T-110, criterion 52). Each event first reads something, then wants
 * the page refreshed: `begin()` when it arrives, and the returned function when its read is done.
 * - One event alone refreshes the moment its read is done, with no added delay.
 * - While others are still reading, it waits for them, at most `gapMs`, and one refresh covers all.
 * - Refreshes are at least `gapMs` apart, so a busy evening never keeps the page from answering a tap.
 */
export function refreshTogether(refresh: () => void, gapMs = 1000) {
  let reading = 0
  let wanted = false
  let last = -Infinity
  let timer: ReturnType<typeof setTimeout> | undefined

  function run() {
    clearTimeout(timer)
    timer = undefined
    wanted = false
    last = Date.now()
    refresh()
  }
  function settle() {
    if (!wanted) return
    const rest = last + gapMs - Date.now()
    if (reading === 0 && rest <= 0) run()
    else timer ??= setTimeout(run, reading === 0 ? rest : gapMs)
  }

  return {
    begin() {
      let open = true
      reading += 1
      return () => {
        if (!open) return
        open = false
        reading -= 1
        wanted = true
        settle()
      }
    },
    stop() {
      clearTimeout(timer)
      timer = undefined
      wanted = false
    },
  }
}
