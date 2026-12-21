self.addEventListener("push", (event) => {
  let data = {}
  try { data = event.data?.json() || {} } catch { data = {} }
  const title = "LOCKED75"
  const candidate = typeof data.body === "string" ? data.body.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim() : ""
  const body = candidate ? Array.from(candidate).slice(0, 120).join("") : "New squad activity in LOCKED75."
  event.waitUntil(self.registration.showNotification(title, { body, tag: typeof data.notificationId === "string" ? data.notificationId : "locked75-notification", data: { notificationId: typeof data.notificationId === "string" ? data.notificationId : "" } }))
})
self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow("/friends"))
})
