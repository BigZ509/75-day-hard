self.addEventListener("push", (event) => {
  let data = {}
  try { data = event.data?.json() || {} } catch { data = {} }
  const title = "LOCKED75"
  const body = "There is new squad activity. Open LOCKED75 to catch up."
  event.waitUntil(self.registration.showNotification(title, { body, tag: typeof data.notificationId === "string" ? data.notificationId : "locked75-notification", data: { notificationId: typeof data.notificationId === "string" ? data.notificationId : "" } }))
})
self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow("/friends"))
})
