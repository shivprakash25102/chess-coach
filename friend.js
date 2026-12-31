// Connects two browsers, so friends can play without accounts.
// PeerJS helps the browsers find each other. After that, moves go straight between them.
const PREFIX = "chess-coach-";
const RETRY = 3000; // try again after 3 seconds
const SILENCE = 12000; // no word for 12 seconds means the connection is gone

function loadPeerJs() {
  if (window.Peer) return Promise.resolve();
  return new Promise((ready, failed) => {
    const script = document.createElement("script");
    script.src = "peerjs.js";
    script.onload = ready;
    script.onerror = () => failed(new Error("Can't connect. Check your internet and refresh the page."));
    document.head.append(script);
  });
}

export function newCode() {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789"; // without 0, o, 1, i and l, which look alike
  return [...crypto.getRandomValues(new Uint8Array(10))].map((n) => letters[n % letters.length]).join("");
}

// "isHost" is true for the player who made the link.
// "onState" is called with "waiting", "connected" or "lost". "onMessage" gets whatever the friend sends.
export async function openLine({ code, isHost, onState, onMessage }) {
  await loadPeerJs();
  let peer = null;
  let line = null; // the open connection to the friend
  let closed = false;
  let lastHeard = 0;
  let retry = null;
  let tries = 0;

  function later() {
    clearTimeout(retry);
    retry = setTimeout(recover, RETRY);
  }

  // Looks at what is missing and fixes one thing at a time, until the friend is connected.
  function recover() {
    if (closed) return;
    if (!peer || peer.destroyed) return begin();
    if (peer.disconnected) {
      peer.reconnect();
      return later();
    }
    if (!peer.open) {
      tries += 1;
      return tries > 3 ? begin() : later();
    }
    if (!isHost && !line) {
      use(peer.connect(PREFIX + code, { reliable: true }));
      later(); // if the friend doesn't answer, call again
    }
  }

  function use(connection) {
    connection.on("open", () => {
      if (closed) return connection.close();
      const old = line;
      line = connection;
      old?.close();
      lastHeard = Date.now();
      onState("connected");
    });
    connection.on("data", (data) => {
      if (connection !== line) return;
      lastHeard = Date.now();
      if (data && typeof data === "object" && data.type !== "ping") onMessage(data);
    });
    connection.on("close", () => connection === line && lost());
    connection.on("error", () => connection === line && lost());
  }

  function lost() {
    line = null;
    if (closed) return;
    onState("lost");
    later();
  }

  function begin() {
    peer?.destroy();
    tries = 0;
    peer = isHost ? new Peer(PREFIX + code) : new Peer();
    peer.on("open", () => {
      if (isHost && !line) onState("waiting");
      recover();
    });
    peer.on("connection", (connection) => {
      if (!line) return use(connection);
      // Someone else opened the link, or the friend came back. Only let them in if the old line is silent.
      if (Date.now() - lastHeard > 6000) use(connection);
      else connection.on("open", () => {
        connection.send({ type: "full" });
        setTimeout(() => connection.close(), 500);
      });
    });
    peer.on("disconnected", later);
    // This also happens when the friend's page sleeps for a moment, for example while they are in WhatsApp.
    peer.on("error", later);
    later();
  }

  const beat = setInterval(() => {
    if (!line) return;
    if (Date.now() - lastHeard > SILENCE) {
      const old = line;
      lost();
      old.close();
    } else if (line.open) line.send({ type: "ping" });
  }, 2500);

  // Phones pause a page in the background. When it is opened again, connect straight away.
  function wake() {
    if (document.hidden || closed) return;
    lastHeard = Math.max(lastHeard, Date.now() - SILENCE + 5000);
    recover();
  }
  document.addEventListener("visibilitychange", wake);

  begin();
  return {
    send: (data) => line?.open && line.send(data),
    close() {
      closed = true;
      clearInterval(beat);
      clearTimeout(retry);
      document.removeEventListener("visibilitychange", wake);
      setTimeout(() => peer?.destroy(), 300); // leaves time for the last message
    },
  };
}
