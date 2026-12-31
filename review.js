// Checks every move of one game with the Stockfish engine, on the visitor's own device.
import { Chess } from "./chess.js";

const ENGINE = "stockfish-19-lite-single.js";
// Stop thinking about a position at this depth or after this many milliseconds.
const DEPTH = 14;
const TIME = 500;

const NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const part = (id) => document.getElementById(id);

let engine = null;
let newestReview = 0;
let review = null; // the game now on the screen
let current = 0;

function startEngine() {
  return new Promise((ready, failed) => {
    const worker = new Worker(ENGINE);
    worker.onerror = () => failed(new Error("The chess engine didn't start. Refresh the page and try again."));
    worker.onmessage = ({ data }) => {
      if (data === "uciok") worker.postMessage("isready");
      if (data === "readyok") ready(worker);
    };
    worker.postMessage("uci");
  });
}

// Asks the engine about one position. The score is in hundredths of a pawn, from White's side.
function askEngine(fen) {
  return new Promise((done) => {
    let score = 0;
    engine.onmessage = ({ data }) => {
      const found = /\bscore (cp|mate) (-?\d+)/.exec(data);
      if (found && !/bound/.test(data)) {
        const value = Number(found[2]);
        score = found[1] === "cp" ? value : value > 0 ? 10000 : -10000;
      }
      if (data.startsWith("bestmove")) {
        done({ score: fen.includes(" w ") ? score : -score, best: data.split(" ")[1] });
      }
    };
    engine.postMessage("position fen " + fen);
    engine.postMessage(`go depth ${DEPTH} movetime ${TIME}`);
  });
}

async function lookAt(fen) {
  const board = new Chess(fen);
  if (board.isCheckmate()) return { score: board.turn() === "w" ? -10000 : 10000, best: null };
  if (board.isGameOver()) return { score: 0, best: null };
  return askEngine(fen);
}

// Turns an engine score into White's chance of winning, from 0 to 100.
function winningChance(score) {
  const capped = Math.max(-1000, Math.min(1000, score));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * capped)) - 1);
}

function play(fen, move) {
  const board = new Chess(fen);
  const played = board.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] });
  return { board, played };
}

// Explains what the opponent can do next, using only facts from the board.
function whatItAllows(fen, reply) {
  if (!reply) return "";
  const { board, played } = play(fen, reply);
  if (board.isCheckmate()) return `It allows checkmate with ${played.san}.`;
  const victim = played.color === "w" ? "b" : "w";
  const attacked = board.board().flat()
    .filter((piece) => piece && piece.color === victim && "qrk".includes(piece.type))
    .filter((piece) => board.attackers(piece.square, played.color).includes(played.to))
    .map((piece) => piece.type)
    .sort((a, b) => "kqr".indexOf(a) - "kqr".indexOf(b));
  if (attacked.length >= 2) {
    const taking = played.captured ? `takes the ${NAMES[played.captured]} and ` : "";
    return `It allows ${played.san}, which ${taking}attacks the ${NAMES[attacked[0]]} and ${NAMES[attacked[1]]} at the same time.`;
  }
  if (played.captured) return `The best reply is ${played.san}, taking the ${NAMES[played.captured]}.`;
  return `The best reply is ${played.san}.`;
}

function readMoves(pgn) {
  const board = new Chess();
  board.loadPgn(pgn);
  return board.history({ verbose: true });
}

async function reviewGame({ pgn, colour, title }) {
  const thisReview = ++newestReview;
  const stopped = () => thisReview !== newestReview;
  part("review").hidden = false;
  part("review-title").textContent = title;
  part("review-body").hidden = true;
  part("review-status").textContent = "Starting the chess engine...";
  part("review").scrollIntoView({ block: "start" });

  try {
    const moves = readMoves(pgn);
    if (!moves.length) throw new Error("This game has no moves.");
    // An old review may still be thinking, so each review gets a fresh engine.
    engine?.terminate();
    engine = await startEngine();
    if (stopped()) return;

    const checked = [];
    let before = await lookAt(moves[0].before);
    for (const [i, move] of moves.entries()) {
      if (stopped()) return;
      part("review-status").textContent = `Checking move ${i + 1} of ${moves.length}...`;
      const after = await lookAt(move.after);
      const side = move.color === "w" ? 1 : -1;
      const lost = Math.max(0, side * (winningChance(before.score) - winningChance(after.score)));
      const isBest = before.best === move.lan;
      checked.push({
        number: Math.floor(i / 2) + 1,
        colour: move.color === "w" ? "white" : "black",
        san: move.san, from: move.from, to: move.to, fen: move.after,
        chance: winningChance(after.score),
        lost: isBest ? 0 : lost,
        isBest,
        better: before.best && play(move.before, before.best).played.san,
        reply: after.best,
      });
      before = after;
    }
    if (stopped()) return;
    engine.terminate();
    engine = null;
    review = { moves: checked, colour };
    showReview();
  } catch (error) {
    if (stopped()) return;
    const cannotRead = /pgn|expected|invalid move/i.test(error.message);
    part("review-status").textContent = cannotRead
      ? "This doesn't look like a complete game. Copy the whole PGN and paste it again."
      : error.message;
  }
}

function moveName(move) {
  return `${move.number}${move.colour === "white" ? "." : "..."} ${move.san}`;
}

function showReview() {
  const mine = review.moves.map((move, i) => ({ ...move, i })).filter((move) => move.colour === review.colour);
  const worst = mine.filter((move) => move.lost >= 10).sort((a, b) => b.lost - a.lost).slice(0, 3);
  part("review-status").textContent = worst.length
    ? (worst.length === 1 ? "This move cost you the most." : `These ${worst.length} moves cost you the most.`)
    : "You made no big mistakes in this game.";
  part("moments").replaceChildren(...worst.sort((a, b) => a.i - b.i).map((move) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = moveName(move);
    button.onclick = () => showMove(move.i);
    return button;
  }));
  part("slider").max = review.moves.length - 1;
  part("review-body").hidden = false;
  drawGraph();
  showMove(worst.length ? worst[0].i : 0);
}

function showMove(i) {
  current = Math.max(0, Math.min(review.moves.length - 1, i));
  const move = review.moves[current];
  const label = labelFor(move);
  const who = move.colour === review.colour ? "You" : "Your opponent";

  drawPosition(part("position"), move.fen, move.from, move.to, review.colour === "black");
  part("position").setAttribute("aria-label", `Board after ${moveName(move)}`);
  part("move").textContent = `${moveName(move)}: ${label.name}`;
  part("move").className = label.tone;

  let note = `${who} played the move the engine likes most.`;
  if (!move.isBest) note = `${who} played ${move.san}. The engine prefers ${move.better}.`;
  if (move.lost >= 10) note += " " + whatItAllows(move.fen, move.reply);
  part("note").textContent = note;

  const chance = review.colour === "white" ? move.chance : 100 - move.chance;
  part("chance").textContent = `Your winning chance after this move: ${Math.round(chance)}%`;
  part("slider").value = current;
  part("slider").setAttribute("aria-valuetext", part("move").textContent);
  part("graph").querySelector(".now").setAttribute("transform", `translate(${graphX(current)} 0)`);
}

const graphX = (i) => (300 * i) / Math.max(1, review.moves.length - 1);

function drawGraph() {
  const graph = part("graph");
  graph.replaceChildren();
  const height = (move) => 58 - 0.56 * (review.colour === "white" ? move.chance : 100 - move.chance);
  drawPart("line", { x1: 0, x2: 300, y1: 30, y2: 30, class: "half" }, graph);
  drawPart("polyline", { points: review.moves.map((move, i) => `${graphX(i)},${height(move)}`).join(" ") }, graph);
  drawPart("line", { x1: 0, x2: 0, y1: 0, y2: 60, class: "now" }, graph);
}

part("slider").oninput = (event) => showMove(Number(event.target.value));
part("back").onclick = () => showMove(current - 1);
part("next").onclick = () => showMove(current + 1);

part("paste-form").onsubmit = (event) => {
  event.preventDefault();
  const pgn = part("pgn").value.trim();
  if (!pgn) {
    part("paste-message").textContent = "Paste a game first.";
    return;
  }
  part("paste-message").textContent = "";
  const colour = new FormData(event.target).get("side");
  reviewGame({ pgn, colour, title: "Your pasted game" });
};

window.reviewGame = reviewGame; // lets page.js start a review
