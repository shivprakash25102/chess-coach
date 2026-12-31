// Play a game against the computer, a friend on the same device, or a friend with a link.
import { Chess } from "./chess.js";
import { get, make, button, saved, onOpen, openView } from "./app.js";
import { createBoard } from "./board.js";
import { startEngine, winningChance } from "./engine.js";
import { reasonFor } from "./reasons.js";
import { reviewGame } from "./review.js";
import { openLine, newCode } from "./friend.js";

// "careless" is how often it plays any move at all. "skill" and "elo" are settings of the engine.
const LEVELS = [
  { name: "Just learning", careless: 0.35, skill: 0, depth: 1, time: 50 },
  { name: "Beginner", careless: 0.12, skill: 0, depth: 2, time: 50 },
  { name: "Casual player", careless: 0, elo: 1320, depth: 5, time: 100 },
  { name: "Club player", careless: 0, elo: 1700, depth: 12, time: 300 },
  { name: "Strong club player", careless: 0, elo: 2200, depth: 14, time: 400 },
  { name: "The full engine", careless: 0, skill: 20, depth: 18, time: 800 },
];
const BLUNDER = 20; // the same number as in labels.js

const board = createBoard(get("play-board"), { onMove: yourMove });
let game = null;
let engine = null;
let line = null;
let ticker = null;

const other = (side) => (side === "w" ? "b" : "w");
const word = (side) => (side === "w" ? "White" : "Black");

// ---------- Starting ----------

get("level").replaceChildren(...LEVELS.map((level, i) => new Option(level.name, i)));
get("level").value = saved.read("level", 2);

function showChoices() {
  const against = new FormData(get("setup")).get("against");
  for (const part of get("setup").querySelectorAll("[data-for]")) part.hidden = !part.dataset.for.split(" ").includes(against);
  get("begin").textContent = against === "link" ? "Make a link" : "Start the game";
}
get("setup").onchange = showChoices;
showChoices();

get("setup").onsubmit = (event) => {
  event.preventDefault();
  const choice = new FormData(event.target);
  const against = choice.get("against");
  const wish = choice.get("colour");
  const colour = wish === "either" ? (Math.random() < 0.5 ? "w" : "b") : wish[0];
  saved.write("level", Number(choice.get("level")));
  const time = against === "computer" ? "" : choice.get("time");
  if (against === "link") return invite(colour, time);
  begin({ against, you: against === "here" ? "wb" : colour, level: Number(choice.get("level")), warn: choice.has("warn"), time });
};

function begin({ against, you, level = 2, warn = false, time = "", start, moves = [], left, round = 1 }) {
  engine?.stop();
  engine = null;
  const [seconds, extra] = time.split("+").map(Number);
  game = {
    against, you, level, warn, time, round,
    chess: start ? new Chess(start) : new Chess(),
    start: start ?? null,
    left: time ? left ?? { w: seconds * 1000, b: seconds * 1000 } : null,
    extra: (extra || 0) * 1000,
    turnBegan: null, // the moment the clock of the side to move began, or null when it stands still
    paused: false,
    flipped: you === "b",
    question: null, // a question to the player: { text, answers }
    arrows: [],
    note: "",
    over: null,
    busy: false,
  };
  for (const move of moves) game.chess.move(move);
  clearInterval(ticker);
  ticker = game.left ? setInterval(tick, 200) : null;
  startClock();
  show("table");
  finishIfOver();
  draw();
  if (against === "computer") computerMove();
}

function show(part) {
  for (const id of ["setup", "invite", "table"]) get(id).hidden = id !== part;
}

function leave() {
  line?.send({ type: "bye" });
  line?.close();
  line = null;
  engine?.stop();
  engine = null;
  clearInterval(ticker);
  game = null;
  sessionStorage.removeItem("chess-coach-line");
  if (location.search.includes("join=")) history.replaceState(null, "", location.pathname + "#play");
  offerResume();
  show("setup");
}

function offerResume() {
  get("resume").hidden = !saved.read("game", null);
}
get("resume").onclick = () => begin(saved.read("game", null));

// ---------- Moves ----------

const canMove = () => {
  if (!game || game.over || game.busy || game.question?.blocks || game.paused) return "";
  return game.against === "here" ? game.chess.turn() : game.you;
};

async function yourMove(lan) {
  const before = game.chess.fen();
  const played = addMove(lan);
  if (game.over) return draw();
  if (game.against === "computer") {
    if (game.warn && (await looksBad(before, played))) return;
    computerMove();
  }
}

// Plays a move on the board and moves the clocks. Everyone's moves come through here.
function addMove(move) {
  const side = game.chess.turn();
  stopClock();
  const played = game.chess.move(typeof move === "string" && /^[a-h][1-8][a-h][1-8]/.test(move)
    ? { from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] } : move);
  if (game.left && game.chess.history().length > 1) game.left[side] += game.extra;
  game.arrows = [];
  game.note = "";
  if (!game.question?.stays) game.question = null;
  knock(played.captured);
  startClock();
  finishIfOver();
  save();
  draw();
  if (game.against === "link" && game.you === side) sendMoves();
  return played;
}

function finishIfOver() {
  const { chess } = game;
  if (chess.isCheckmate()) finish(other(chess.turn()), "by checkmate");
  else if (chess.isStalemate()) finish(null, "by stalemate");
  else if (chess.isThreefoldRepetition()) finish(null, "because the same position came three times");
  else if (chess.isInsufficientMaterial()) finish(null, "because there are too few pieces left");
  else if (chess.isDraw()) finish(null, "by the 50-move rule");
}

function finish(winner, how) {
  if (game.over) return;
  stopClock();
  game.over = { winner, how };
  game.question = null;
  game.arrows = [];
  game.note = "";
  save();
}

async function getEngine() {
  const owner = game;
  engine ??= await startEngine();
  return game === owner ? engine : null;
}

// The coach: looks at your move before the computer answers it.
async function looksBad(before, played) {
  const owner = game;
  game.busy = true;
  draw();
  try {
    const thinker = await getEngine();
    if (!thinker) return true;
    const [then, now] = [await thinker.look(before, { depth: 12, time: 300 }), await thinker.look(played.after, { depth: 12, time: 300 })];
    if (game !== owner) return true;
    const lost = winningChance(then[0]) - (100 - winningChance(now[0]));
    if (then[0].move === played.lan || lost < BLUNDER) return false;
    game.question = {
      blocks: true,
      text: `Careful with ${played.san}. ${reasonFor(played, then, now, "your opponent").text}`,
      answers: [["Take it back", () => {
        game.chess.undo();
        game.question = null;
        save();
        draw();
      }], ["Play it anyway", () => {
        game.question = null;
        computerMove();
      }]],
    };
    return true;
  } catch (error) {
    game.note = error.message;
    return false;
  } finally {
    if (game === owner) {
      game.busy = false;
      draw();
    }
  }
}

async function computerMove() {
  if (game.over || game.chess.turn() === game.you) return draw();
  const owner = game;
  game.busy = true;
  draw();
  try {
    const thinker = await getEngine();
    if (!thinker) return;
    const [move] = await Promise.all([
      thinker.choose(game.chess.fen(), LEVELS[game.level]),
      new Promise((done) => setTimeout(done, 450)), // an instant answer feels rude
    ]);
    if (game !== owner) return;
    game.busy = false;
    addMove(move);
  } catch (error) {
    if (game !== owner) return;
    game.busy = false;
    game.note = error.message;
    draw();
  }
}

async function hint() {
  const owner = game;
  const fen = game.chess.fen();
  game.busy = true;
  draw();
  const thinker = await getEngine();
  const [best] = thinker ? await thinker.look(fen) : [];
  if (game !== owner) return;
  game.busy = false;
  if (best) game.arrows = [{ from: best.move.slice(0, 2), to: best.move.slice(2, 4), tone: "good" }];
  draw();
}

function takeBack() {
  game.chess.undo();
  if (game.against === "computer" && game.chess.turn() !== game.you) game.chess.undo();
  game.over = null;
  game.arrows = [];
  game.note = "";
  save();
  draw();
  if (game.against === "computer") computerMove();
}

// Keeps the game, so it is still there after closing the page.
function save() {
  if (game.against === "link") {
    const { you, time, left, round } = game;
    lineInfo({ you, time, left, round, moves: game.chess.history() });
    return;
  }
  const { against, you, level, warn, time, start, left } = game;
  const moves = game.chess.history();
  saved.write("game", game.over || !moves.length ? null : { against, you, level, warn, time, start: start ?? undefined, left, moves });
}

// ---------- Clocks ----------

function startClock() {
  // The clocks start after White's first move, so nobody loses time while getting ready.
  const isRunning = game.left && !game.over && !game.paused && game.chess.history().length > 0;
  game.turnBegan = isRunning ? Date.now() : null;
}

function stopClock() {
  if (game.turnBegan) game.left[game.chess.turn()] -= Date.now() - game.turnBegan;
  game.turnBegan = null;
}

function timeLeft(side) {
  const used = game.turnBegan && game.chess.turn() === side ? Date.now() - game.turnBegan : 0;
  return game.left[side] - used;
}

function tick() {
  if (!game?.left || game.over || !game.turnBegan) return;
  const side = game.chess.turn();
  const left = timeLeft(side);
  // In a link game each player watches their own clock. The wait is for a last move still on its way.
  const isYours = game.against === "here" || side === game.you;
  if (left <= (isYours ? 0 : -4000)) {
    stopClock();
    game.left[side] = 0;
    const loneKing = game.chess.board().flat().filter((piece) => piece?.color === other(side)).length === 1;
    finish(loneKing ? null : other(side), loneKing ? "because a king alone can't win on time" : "on time");
    if (game.against === "link" && isYours) line?.send({ type: "end", why: "time", round: game.round });
    draw();
    return;
  }
  drawPlayers();
}

function clockText(milliseconds) {
  const all = Math.max(0, milliseconds) / 1000;
  if (all < 10) return `0:0${(Math.floor(all * 10) / 10).toFixed(1)}`;
  return `${Math.floor(all / 60)}:${String(Math.floor(all % 60)).padStart(2, "0")}`;
}

// ---------- The page ----------

function nameOf(side) {
  if (game.against === "here") return word(side);
  if (side === game.you) return "You";
  return game.against === "link" ? "Your friend" : `Computer: ${LEVELS[game.level].name.toLowerCase()}`;
}

function drawPlayers() {
  const bottom = game.flipped ? "b" : "w";
  for (const [id, side] of [["player-top", other(bottom)], ["player-bottom", bottom]]) {
    const strip = get(id);
    const parts = [make("span", nameOf(side))];
    if (game.left) parts.push(make("span", clockText(timeLeft(side)), `clock${game.turnBegan && game.chess.turn() === side ? " running" : ""}`));
    strip.replaceChildren(...parts);
  }
}

function statusText() {
  if (game.over) {
    const { winner, how } = game.over;
    if (!winner) return `Draw, ${how}`;
    if (game.against === "here") return `${word(winner)} wins ${how}`;
    return winner === game.you ? `You win ${how}` : `You lose ${how}`;
  }
  if (game.question?.blocks) return "Are you sure?";
  const side = game.chess.turn();
  const check = game.chess.inCheck() ? ", in check" : "";
  if (game.against === "here") return `${word(side)} to move${check}`;
  if (side === game.you) return check ? "Your move. You are in check" : "Your move";
  return game.against === "link" ? "Your friend's move" : "The computer is thinking";
}

function draw() {
  if (!game) return;
  const moves = game.chess.history({ verbose: true });
  const last = moves.at(-1);
  board.show({
    fen: game.chess.fen(), last: last && [last.from, last.to], flipped: game.flipped,
    canMove: canMove(), arrows: game.arrows, label: `Chess board. ${statusText()}`,
  });
  drawPlayers();
  get("play-status").textContent = statusText();
  get("play-note").textContent = game.question?.text ?? game.note;
  get("play-question").replaceChildren(...(game.question?.answers ?? []).map(([text, action], i) => button(text, action, i ? "plain" : "")));

  const yourTurn = Boolean(canMove()) && game.chess.turn() === game.you;
  const actions = [];
  if (game.over) {
    if (moves.length) actions.push(button("Check every move", review));
    actions.push(button("Play again", again, "plain"));
  } else if (!game.question?.blocks) {
    if (game.against === "computer") {
      const hintButton = button("Show a hint", hint, "plain");
      hintButton.disabled = !yourTurn;
      actions.push(hintButton);
    }
    if (game.against !== "link") {
      const back = button("Take back", takeBack, "plain");
      back.disabled = game.busy || moves.length < (game.against === "computer" && game.you === "b" ? 2 : 1);
      actions.push(back);
    } else {
      const offer = button("Offer a draw", offerDraw, "plain");
      offer.disabled = game.offered || game.paused || moves.length < 2;
      actions.push(offer);
    }
    actions.push(button("Resign", askResign, "plain"));
  }
  actions.push(button("Turn board", () => {
    game.flipped = !game.flipped;
    draw();
  }, "plain"));
  actions.push(button(saved.read("sound", true) ? "Sound off" : "Sound on", () => {
    saved.write("sound", !saved.read("sound", true));
    draw();
  }, "plain"));
  actions.push(button("New game", game.over ? leave : askLeave, "plain"));
  get("play-actions").replaceChildren(...actions);

  const text = get("play-moves");
  text.replaceChildren();
  for (const [i, move] of moves.entries()) {
    const number = move.before.split(" ")[5];
    if (move.color === "w" || i === 0) text.append(make("span", number + (move.color === "w" ? "." : "..."), "number"));
    text.append(make("span", move.san), " ");
  }
}

function ask(text, yes, action) {
  game.question = {
    text,
    answers: [[yes, () => {
      game.question = null;
      action();
    }], ["No, keep playing", () => {
      game.question = null;
      draw();
    }]],
  };
  draw();
}

function askResign() {
  ask("Do you want to resign? You will lose this game.", "Yes, resign", () => {
    const loser = game.against === "here" ? game.chess.turn() : game.you;
    finish(other(loser), "by resignation");
    line?.send({ type: "end", why: "resign", round: game.round });
    draw();
  });
}

function askLeave() {
  if (game.against !== "link" || game.over) return leave(); // the game is saved, so nothing is lost
  ask("If you leave now, this game ends for both of you.", "Yes, leave", leave);
}

function review() {
  const { chess, over, against, you } = game;
  const names = { w: nameOf("w"), b: nameOf("b") };
  chess.setHeader("White", names.w === "You" ? "Me" : names.w);
  chess.setHeader("Black", names.b === "You" ? "Me" : names.b);
  chess.setHeader("Date", new Date().toISOString().slice(0, 10).replaceAll("-", "."));
  chess.setHeader("Result", !over.winner ? "1/2-1/2" : over.winner === "w" ? "1-0" : "0-1");
  const colour = against === "here" ? null : you === "w" ? "white" : "black";
  const title = { computer: "You against the computer", link: "You against your friend", here: "Your game" }[against];
  reviewGame({ pgn: chess.pgn(), colour, title });
}

function again() {
  if (game.against !== "link") {
    const { against, you, level, warn, time, start } = game;
    return begin({ against, you, level, warn, time, start: start ?? undefined });
  }
  game.wantsAgain = true;
  game.note = "Waiting for your friend to say yes.";
  line?.send({ type: "again", round: game.round });
  draw();
  startNextRound();
}

// A short wooden knock, made from noise, so no sound file is needed.
let sound = null;
function knock(isCapture) {
  if (!saved.read("sound", true)) return;
  try {
    sound ??= new AudioContext();
    const length = 0.07;
    const noise = sound.createBuffer(1, sound.sampleRate * length, sound.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 6;
    const source = sound.createBufferSource();
    const wood = sound.createBiquadFilter();
    const volume = sound.createGain();
    source.buffer = noise;
    wood.type = "bandpass";
    wood.frequency.value = isCapture ? 900 : 520;
    volume.gain.value = 1.6;
    source.connect(wood).connect(volume).connect(sound.destination);
    source.start();
  } catch { /* no sound on this device */ }
}

// ---------- A friend with a link ----------

// Remembers a link game in this tab, so refreshing the page doesn't end it.
function lineInfo(changes) {
  let info = {};
  try {
    info = JSON.parse(sessionStorage.getItem("chess-coach-line")) ?? {};
    if (changes) {
      info = { ...info, ...changes };
      sessionStorage.setItem("chess-coach-line", JSON.stringify(info));
    }
  } catch { /* not remembered */ }
  return info;
}

function linkFor(code) {
  return `${location.origin}${location.pathname}?join=${code}#play`;
}

function invite(you, time) {
  const code = newCode();
  sessionStorage.removeItem("chess-coach-line");
  lineInfo({ code, isHost: true, you, time, round: 1, moves: [] });
  history.replaceState(null, "", `?join=${code}#play`);
  connect();
}

// Runs when the page opens with ?join= in its address.
export function joinFromLink() {
  const code = new URLSearchParams(location.search).get("join");
  if (!code || !/^[a-z0-9]{10}$/.test(code)) return;
  if (lineInfo().code !== code) {
    sessionStorage.removeItem("chess-coach-line");
    lineInfo({ code, isHost: false });
  }
  location.hash = "play";
  connect();
}

async function connect() {
  const { code, isHost } = lineInfo();
  get("invite").querySelector("h1").textContent = isHost ? "Send this link to your friend" : "Joining your friend's game";
  get("invite").querySelector("p").textContent = isHost
    ? "The game starts as soon as they open it. Keep this page open."
    : "The game starts as soon as you are both connected.";
  get("invite-link").hidden = get("invite-send").hidden = !isHost;
  get("invite-link").value = linkFor(code);
  get("invite-send").textContent = navigator.share ? "Send the link" : "Copy the link";
  get("invite-status").textContent = "Connecting...";
  show("invite");
  try {
    line = await openLine({ code, isHost, onState: lineChanged, onMessage: heard });
  } catch (error) {
    get("invite-status").textContent = error.message;
  }
}

get("invite-send").onclick = async () => {
  const url = get("invite-link").value;
  try {
    if (navigator.share) await navigator.share({ title: "Chess", text: "Play chess with me", url });
    else {
      await navigator.clipboard.writeText(url);
      get("invite-status").textContent = "Link copied. Paste it in a message to your friend.";
    }
  } catch (error) {
    if (error.name === "AbortError") return; // the visitor closed the share window
    get("invite-link").select();
    get("invite-status").textContent = "Copy the link from the box above.";
  }
};
get("invite-cancel").onclick = leave;
get("invite-link").onfocus = (event) => event.target.select();

function lineChanged(state) {
  const { isHost, moves } = lineInfo();
  if (state === "waiting") get("invite-status").textContent = "Ready. Waiting for your friend to open the link.";
  if (state === "connected" && !isHost) line.send({ type: "hello", moves: moves ?? [], round: lineInfo().round ?? 1 });
  if (state === "lost") {
    get("invite-status").textContent = "The connection dropped. Trying again...";
    if (game?.against === "link" && !game.over) {
      stopClock();
      game.paused = true;
      game.note = "Your friend's connection dropped. The game continues when they come back.";
      draw();
    }
  }
}

function sendMoves() {
  line?.send({ type: "moves", round: game.round, moves: game.chess.history(), left: game.left });
}

// Adds moves the friend made. They must follow on from ours, be legal, and be for the friend's pieces.
function takeMoves(moves, left) {
  const known = game.chess.history();
  if (!Array.isArray(moves) || !known.every((move, i) => move === moves[i])) return;
  for (const move of moves.slice(known.length)) {
    if (game.over || game.chess.turn() === game.you || typeof move !== "string") return;
    try {
      addMove(move);
    } catch {
      return; // not a legal move
    }
    const side = other(game.you);
    if (game.left && Number.isFinite(left?.[side])) game.left[side] = Math.min(left[side], game.left[side] + game.extra + 5000);
  }
  save();
  draw();
}

function welcomeFriend() {
  const { you, time, round } = lineInfo();
  line.send({
    type: "welcome", you: other(you), time, round,
    moves: game.chess.history(), left: game.left, over: game.over,
  });
}

function heard(message) {
  const { isHost } = lineInfo();
  if (message.type === "full") {
    if (lineInfo().you) return; // it's our own seat, still warm from before a refresh, so keep trying
    line?.close();
    line = null;
    get("invite-status").textContent = "Two people are already playing this game. Ask your friend for a new link.";
    return;
  }

  // The friend's page opened, or came back after a break.
  if (message.type === "hello" && isHost) {
    const { you, time, round, moves, left } = lineInfo();
    if (!game) begin({ against: "link", you, time, round, moves, left });
    game.paused = false;
    game.note = "";
    if (message.round === game.round) takeMoves(message.moves, game.left);
    startClock();
    welcomeFriend();
    draw();
    return;
  }
  if (message.type === "welcome" && !isHost) {
    const { you, time, round, moves, left, over } = message;
    if (!["w", "b"].includes(you) || !Array.isArray(moves) || !moves.every((move) => typeof move === "string")) return;
    const clocksFit = Number.isFinite(left?.w) && Number.isFinite(left?.b);
    try {
      begin({ against: "link", you, time: /^\d+\+\d+$/.test(time) ? time : "", round, moves, left: clocksFit ? left : undefined });
    } catch {
      return;
    }
    if (over && !game.over) finish(["w", "b"].includes(over.winner) ? over.winner : null, String(over.how));
    save();
    draw();
    return;
  }

  if (!game || game.against !== "link") return;
  if (message.type === "bye") {
    if (!game.over) finish(game.you, "because your friend left");
    game.note = "Your friend left.";
    line?.close();
    line = null;
    draw();
    return;
  }
  if (message.round !== game.round) return;
  if (message.type === "moves") takeMoves(message.moves, message.left);
  if (message.type === "end" && !game.over) {
    if (message.why === "resign") finish(game.you, "because your friend resigned");
    if (message.why === "time") finish(game.you, "on time");
    if (message.why === "draw" && game.offered) finish(null, "by agreement");
    draw();
  }
  if (message.type === "draw?" && !game.over) {
    game.question = {
      stays: true,
      text: "Your friend offers a draw.",
      answers: [["Accept the draw", () => {
        line?.send({ type: "end", why: "draw", round: game.round });
        finish(null, "by agreement");
        draw();
      }], ["Keep playing", () => {
        game.question = null;
        line?.send({ type: "no draw", round: game.round });
        draw();
      }]],
    };
    draw();
  }
  if (message.type === "no draw") {
    game.offered = false;
    game.note = "Your friend wants to keep playing.";
    draw();
  }
  if (message.type === "again") {
    game.friendWantsAgain = true;
    if (!game.wantsAgain) game.note = "Your friend wants to play again.";
    draw();
    startNextRound();
  }
}

function offerDraw() {
  game.offered = true;
  game.note = "You offered a draw.";
  line?.send({ type: "draw?", round: game.round });
  draw();
}

// When both want another game, the host starts it with the colours swapped.
function startNextRound() {
  if (!game.wantsAgain || !game.friendWantsAgain || !lineInfo().isHost) return;
  const { time } = game;
  const [you, round] = [other(game.you), game.round + 1];
  lineInfo({ you, round, moves: [], left: null });
  begin({ against: "link", you, time, round });
  welcomeFriend();
}

// ---------- Coming from other parts of the site ----------

addEventListener("play-from", ({ detail }) => {
  if (new Chess(detail.fen).isGameOver()) return;
  if (line) leave();
  openView("play");
  begin({ against: "computer", you: detail.colour[0], level: saved.read("level", 2), warn: true, start: detail.fen });
});
onOpen("play", () => {
  if (!game && get("invite").hidden) {
    offerResume();
    show("setup");
  }
});
