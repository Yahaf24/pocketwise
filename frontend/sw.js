// Shows the reminders the server sends (backend/app/reminders.py) and opens the app when one is tapped.
// It caches nothing and never reads the user's data.

self.addEventListener("push", (event) => {
  const message = event.data ? event.data.json() : {};
  event.waitUntil(self.registration.showNotification(message.title || "PocketWise", {
    body: message.body || "",
    lang: message.lang || "he",
    dir: message.lang === "en" ? "ltr" : "rtl",
    icon: "img/icon-192.png",
    tag: "pocketwise-reminder", // a new reminder replaces the old one, so they never pile up
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow(new URL("index.html#home", self.registration.scope).href));
});
