// Always asks the internet first, so a new version shows at once.
// The saved copy is used only when there is no internet.
const COPY = "chess-coach";
const FILES = [
  "./", "style.css", "main.js", "app.js", "page.js", "games.js", "patterns.js", "labels.js", "pieces.js", "board.js",
  "engine.js", "checkgame.js", "reasons.js", "openings.js", "review.js", "puzzles.js", "practice.js", "play.js",
  "friend.js", "famous.js", "chess.js", "stockfish-19-lite-single.js", "stockfish-19-lite-single.wasm",
  "besley.woff2", "atkinson.woff2", "atkinson-bold.woff2", "icon.svg",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  // A file that can't be saved now is skipped, and gets saved the next time it is used.
  event.waitUntil(caches.open(COPY).then((copy) => Promise.all(FILES.map((file) => copy.add(file).catch(() => {})))));
});
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const copy = await caches.open(COPY);
    try {
      const answer = await fetch(request, { cache: "no-cache" });
      if (answer.ok) copy.put(request.url.split("?")[0], answer.clone()); // saved under the plain name, without "?player=..."
      return answer;
    } catch (error) {
      const old = await copy.match(request.url.split("?")[0]);
      if (old) return old;
      throw error;
    }
  })());
});
