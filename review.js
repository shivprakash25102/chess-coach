// Shows one checked game like a page from a chess book, and looks for what your losses have in common.
import { get, make, button, onOpen, openView } from "./app.js";
import { createBoard } from "./board.js";
import { checkGame, startTeam, readGameText, BIG_MISTAKE } from "./checkgame.js";
import { KINDS } from "./reasons.js";
import { addPuzzles } from "./puzzles.js";
import { FAMOUS } from "./famous.js";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const board = createBoard(get("review-board"));
const checkedGames = new Map(); // games already checked, so opening one again is instant

let newestReview = 0;
let team = null;
let review = null; // the game now on the page
let current = -1; // the move now on the board, or -1 for the start
let showingBetter = false;
let flipped = false;

export async function reviewGame({ pgn, colour, title, subtitle, from = title }) {
  const thisReview = ++newestReview;
  const stopped = () => thisReview !== newestReview;
  team?.stop(); // an older game may still be thinking
  team = null;
  review = null;
  get("review-title").textContent = title;
  get("review-subtitle").textContent = subtitle ?? "";
  get("review-body").hidden = true;
  if (get("review").hidden) get("review-back").hash = get("play").hidden ? "games" : "play";
  get("review-status").textContent = "Starting the chess engine...";
  openView("review");

  try {
    const name = colour + pgn;
    let result = checkedGames.get(name);
    if (!result) {
      readGameText(pgn); // finds problems before the engine starts
      const mine = await startTeam();
      if (stopped()) return mine.stop();
      team = mine;
      result = await checkGame(pgn, colour, team, (done, all) => {
        if (!stopped()) get("review-status").textContent = `Checking the moves: ${Math.round((100 * done) / all)}%`;
      });
      if (stopped()) return;
      team.stop();
      team = null;
      checkedGames.set(name, result);
    }
    const added = addPuzzles(result, from);
    review = result;
    showReview(added, subtitle);
  } catch (error) {
    if (stopped()) return;
    team?.stop();
    team = null;
    get("review-status").textContent = error.message;
  }
}

const isMine = (move) => !review.colour || move.colour === review.colour;

function who(move) {
  if (!review.colour) return move.colour === "white" ? "White" : "Black";
  return isMine(move) ? "You" : "Your opponent";
}

const moveName = (move) => `${move.number}${move.colour === "white" ? "." : "..."} ${move.san}`;

function resultText() {
  const { Result } = review.about;
  if (Result === "1/2-1/2") return "The game was a draw.";
  if (Result !== "1-0" && Result !== "0-1") return "";
  const winner = Result === "1-0" ? "white" : "black";
  if (!review.colour) return winner === "white" ? "White won." : "Black won.";
  return winner === review.colour ? "You won." : "You lost.";
}

function showReview(added, subtitle) {
  flipped = review.colour === "black";
  if (!subtitle) get("review-subtitle").textContent = [review.opening && review.opening + ".", resultText()].filter(Boolean).join(" ");

  const worst = review.moves.map((move, i) => ({ ...move, i }))
    .filter((move) => isMine(move) && move.lost >= BIG_MISTAKE)
    .sort((a, b) => b.lost - a.lost);
  let status = review.colour ? "You made no big mistakes in this game." : "Here is the game with its best and worst moves marked.";
  if (worst.length && review.colour) {
    status = worst.length === 1 ? "One move cost you the most." : `${worst.length} moves cost you the most.`;
  }
  if (added === 1) status += worst.length === 1 ? " It's now a puzzle in Practice." : " One of them is now a puzzle in Practice.";
  if (added > 1) status += added === worst.length ? " They're now puzzles in Practice." : ` ${added} of them are now puzzles in Practice.`;
  get("review-status").textContent = status;

  get("review-body").hidden = false;
  drawText();
  drawMarks();
  drawGraph();
  // Start at the move that matters most: the brilliant one in a famous game, or else the worst one.
  const brilliant = review.moves.findIndex((move) => labelFor(move).tone === "brilliant");
  showMove(!review.colour && brilliant >= 0 ? brilliant : worst[0]?.i ?? 0);
}

// The whole game as text. Every move can be pressed, and the important ones have a comment.
function drawText() {
  const text = get("score-text");
  text.replaceChildren();
  let needsNumber = true; // after a comment, Black's move gets its number again
  let line = make("p");
  review.moves.forEach((move, i) => {
    const label = labelFor(move);
    const pair = make("span", "", "pair"); // keeps a number on the same line as its move
    if (move.colour === "white" || needsNumber) pair.append(make("span", `${move.number}${move.colour === "white" ? "." : "..."}`, "number"));
    const press = button(move.san + label.mark, () => showMove(i, true), `one-move ${label.mark ? label.tone : ""}`);
    press.dataset.i = i;
    pair.append(press);
    line.append(pair, " ");
    needsNumber = false;
    const remark = remarkFor(move, label);
    if (remark) {
      text.append(line, make("p", remark, "remark"));
      line = make("p");
      needsNumber = true;
    }
  });
  if (review.about.Result && review.about.Result !== "*") line.append(make("strong", review.about.Result.replace("1/2-1/2", "½-½")));
  text.append(line);
}

// Why the move was bad, and what was better, without naming the better move twice.
function explain(move) {
  const { text } = move.reason;
  return text.includes(move.bestSan) ? text : `${text} Better was ${move.bestSan}.`.trim();
}

function remarkFor(move, label) {
  if (move.reason) return explain(move);
  if (label.tone === "brilliant") return `${who(move)} gave up material here, and it works.`;
  return "";
}

const COUNTED = ["Brilliant move", "Great move", "Best move", "Small slip", "Mistake", "Blunder"];

function drawMarks() {
  const sides = review.colour === "black" ? ["black", "white"] : ["white", "black"];
  const names = review.colour ? ["You", "Opponent"] : ["White", "Black"];
  const row = (kind, cells, tone) => {
    const line = make("tr");
    cells.forEach((cell, i) => {
      const box = make(kind === "head" || i === 0 ? "th" : "td", String(cell), i === 0 ? tone : "");
      if (box.tagName === "TH") box.scope = kind === "head" ? "col" : "row";
      line.append(box);
    });
    return line;
  };
  const labels = review.moves.map((move) => ({ colour: move.colour, ...labelFor(move) }));
  const rows = [row("head", ["Marks", ...names])];
  rows.push(row("body", ["Accuracy", ...sides.map((side) => (review.accuracy[side] === null ? "" : review.accuracy[side] + "%"))]));
  for (const name of COUNTED) {
    const found = labels.filter((label) => label.name === name);
    if (!found.length) continue;
    const { mark, tone } = found[0];
    rows.push(row("body", [`${name} ${mark}`.trim(), ...sides.map((side) => found.filter((label) => label.colour === side).length)], tone));
  }
  get("marks").replaceChildren(...rows);
}

const graphX = (i) => (300 * (i + 1)) / review.moves.length;
const forReader = (move) => (review.colour === "black" ? 100 - move.white : move.white);

function drawGraph() {
  const graph = get("graph");
  const points = ["0,30", ...review.moves.map((move, i) => `${graphX(i)},${58 - 0.56 * forReader(move)}`)].join(" ");
  graph.innerHTML = `<polygon points="0,60 ${points} 300,60"/><line x1="0" x2="300" y1="30" y2="30" class="half"/><polyline points="${points}"/><line y1="0" y2="60" class="now"/>`;
}

function showMove(i, wasPressed = false) {
  current = Math.max(-1, Math.min(review.moves.length - 1, i));
  showingBetter = false;
  drawMove();
  if (!wasPressed) return;
  // On a phone the board can be off the screen, so bring it back.
  const top = get("review-board").getBoundingClientRect().top;
  if (top < 0 || top > innerHeight * 0.6) get("review-board").scrollIntoView({ block: "start" });
}

function drawMove() {
  const move = review.moves[current];
  for (const old of get("score-text").querySelectorAll("[aria-current]")) old.removeAttribute("aria-current");
  get("score-text").querySelector(`[data-i="${current}"]`)?.setAttribute("aria-current", "true");
  const now = get("graph").querySelector(".now");
  now.setAttribute("x1", graphX(current));
  now.setAttribute("x2", graphX(current));
  get("first").disabled = get("back").disabled = !move;
  get("next").disabled = current === review.moves.length - 1;
  get("better").hidden = !move || move.isBest || move.lost < 2;
  get("better").textContent = showingBetter ? "Show the move played" : "Show the better move";
  get("chance").textContent = "";
  get("play-on").hidden = Boolean(move) && !showingBetter && !move.reply; // the game is over here

  if (!move) {
    board.show({ fen: review.moves[0].before ?? START, flipped, label: "The start of the game" });
    get("move").textContent = "The start of the game";
    get("move").className = "";
    get("note").textContent = "Press Next to go through the moves.";
    return;
  }

  if (showingBetter) {
    board.show({
      fen: move.before, flipped, label: `Board before ${moveName(move)}`,
      arrows: [{ from: move.best.slice(0, 2), to: move.best.slice(2, 4), tone: "good" }],
    }, { animate: false });
    get("move").textContent = `Better: ${moveName({ ...move, san: move.bestSan })}`;
    get("move").className = "good";
    get("note").textContent = `This keeps ${review.colour ? (isMine(move) ? "your" : "your opponent's") : who(move) + "'s"} winning chance at ${Math.round(move.bestChance)}%.`;
    return;
  }

  const label = labelFor(move);
  board.show({
    fen: move.after, last: [move.from, move.to], flipped, label: `Board after ${moveName(move)}`,
    arrows: move.reason && move.reply ? [{ from: move.reply.slice(0, 2), to: move.reply.slice(2, 4), tone: "threat" }] : [],
  });
  get("move").textContent = `${moveName(move)}${label.mark}  ${label.name}`;
  get("move").className = label.tone;
  let note = `The engine likes ${move.bestSan} a little more.`;
  if (label.tone === "book") note = `${who(move)} played a known opening move.`;
  else if (label.tone === "brilliant") note = `${who(move)} gave up material here, and it works.`;
  else if (label.tone === "great") note = `${who(move)} found a move that is much better than any other.`;
  else if (move.isBest) note = `${who(move)} played the move the engine likes most.`;
  else if (move.reason) note = explain(move);
  get("note").textContent = note;
  const chance = Math.round(forReader(move));
  get("chance").textContent = review.colour ? `Your winning chance after this move: ${chance}%` : `White's winning chance after this move: ${chance}%`;
}

get("first").onclick = () => showMove(-1);
get("back").onclick = () => showMove(current - 1);
get("next").onclick = () => showMove(current + 1);
get("turn").onclick = () => {
  flipped = !flipped;
  drawMove();
};
get("better").onclick = () => {
  showingBetter = !showingBetter;
  drawMove();
};
get("graph").onclick = (event) => {
  const box = get("graph").getBoundingClientRect();
  showMove(Math.round(((event.clientX - box.left) / box.width) * review.moves.length) - 1);
};
get("play-on").onclick = () => {
  const move = review.moves[current];
  const fen = !move ? review.moves[0].before : showingBetter ? move.before : move.after;
  dispatchEvent(new CustomEvent("play-from", { detail: { fen, colour: review.colour ?? "white" } }));
};
get("print").onclick = () => print();
get("copy-pgn").onclick = async () => {
  try {
    await navigator.clipboard.writeText(notedPgn());
    get("copy-pgn").textContent = "Copied";
  } catch {
    get("copy-pgn").textContent = "Your browser didn't allow copying";
  }
  setTimeout(() => (get("copy-pgn").textContent = "Copy the game with these notes"), 3000);
};

addEventListener("keydown", (event) => {
  if (!review || get("review").hidden || event.target.closest("input, textarea, select")) return;
  if (event.key === "ArrowLeft") showMove(current - 1);
  else if (event.key === "ArrowRight") showMove(current + 1);
  else return;
  event.preventDefault();
});

// The game as PGN with marks and comments, which other chess sites and apps can open.
function notedPgn() {
  const signs = { "!": "$1", "?": "$2", "!!": "$3", "??": "$4", "?!": "$6" };
  const about = Object.entries(review.about).filter(([, value]) => value).map(([name, value]) => `[${name} "${value}"]`);
  const moves = review.moves.map((move) => {
    const label = labelFor(move);
    const remark = remarkFor(move, label);
    return [moveName(move), signs[label.mark], remark && `{ ${remark} }`].filter(Boolean).join(" ");
  });
  return `${about.join("\n")}\n\n${moves.join(" ")} ${review.about.Result ?? "*"}\n`;
}

onOpen("review", () => {
  if (!get("review-title").textContent) openView("games");
});

export function showFamousGames() {
  const { moves } = readGameText(FAMOUS[0].pgn);
  const last = moves.at(-1);
  createBoard(get("famous-board")).show({ fen: last.after, last: [last.from, last.to], label: "The end of the Opera Game: White gives checkmate" }, { animate: false });
  get("famous-text").textContent = "No username? Open a famous game. This is how the Opera Game ended in 1858.";
  get("famous-list").replaceChildren(...FAMOUS.map((game) =>
    button(game.name, () => reviewGame({ pgn: game.pgn, colour: null, title: game.name, subtitle: game.about }), "plain")));
}

// "Look inside your losses": checks several lost games and counts the kinds of mistake.
let newestSearch = 0;
let lossTeam = null;

export const losses = {
  offer(games, openGame) {
    newestSearch += 1;
    lossTeam?.stop();
    lossTeam = null;
    get("losses").hidden = !games.length;
    get("losses-kinds").replaceChildren();
    get("losses-list").replaceChildren();
    const many = games.length === 1 ? "your last loss" : `your last ${games.length} losses`;
    get("losses-text").textContent = `The engine can check every move of ${many} and count what goes wrong. Your phone may get warm while it thinks.`;
    get("losses-action").replaceChildren(button(`Check ${many}`, () => checkLosses(games, openGame)));
  },
};

async function checkLosses(games, openGame) {
  const thisSearch = ++newestSearch;
  const stopped = () => thisSearch !== newestSearch;
  const say = (text) => (get("losses-text").textContent = text);
  get("losses-action").replaceChildren();
  say("Starting the chess engine...");
  const checked = [];
  let added = 0;
  try {
    const mine = await startTeam();
    if (stopped()) return mine.stop();
    lossTeam = mine;
    for (const [n, game] of games.entries()) {
      const name = game.colour + game.pgn;
      try {
        const result = checkedGames.get(name) ?? await checkGame(game.pgn, game.colour, mine, (done, all) => {
          if (!stopped()) say(`Checking loss ${n + 1} of ${games.length}: ${Math.round((100 * done) / all)}%`);
        });
        if (stopped()) return;
        checkedGames.set(name, result);
        added += addPuzzles(result, `You against ${game.opponent}`);
        checked.push({ game, result });
      } catch { /* a game that can't be read is left out */ }
    }
    mine.stop();
    lossTeam = null;
  } catch (error) {
    if (!stopped()) say(error.message);
    return;
  }
  showLosses(checked, added, openGame);
}

function showLosses(checked, added, openGame) {
  const mistakes = checked.flatMap(({ result }) => result.moves.filter((move) => move.colour === result.colour && move.reason));
  if (!mistakes.length) {
    get("losses-text").textContent = "No single big mistake decided these games. You lost them little by little.";
    return;
  }
  const count = (list, key) => {
    const counts = {};
    for (const item of list) counts[item[key] ?? item.reason[key]] = (counts[item[key] ?? item.reason[key]] ?? 0) + 1;
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  };
  const [phase, inPhase] = count(mistakes, "phase")[0];
  const where = { opening: "in the first 10 moves", middle: "in the middle of the game", endgame: "in the endgame" }[phase];
  let text = mistakes.length === 1 ? "You made 1 big mistake." : `You made ${mistakes.length} big mistakes. ${inPhase} of them came ${where}.`;
  if (added) text += added === 1 ? " 1 is now a puzzle in Practice." : ` ${added} are now puzzles in Practice.`;
  get("losses-text").textContent = text;

  get("losses-kinds").replaceChildren(...count(mistakes, "kind").map(([kind, times]) => {
    const item = make("li");
    item.append(make("span", KINDS[kind]), make("strong", String(times)));
    item.style.setProperty("--share", times / mistakes.length);
    return item;
  }));

  get("losses-list").replaceChildren(...checked.map(({ game, result }) => {
    const worst = result.moves.filter((move) => move.colour === result.colour && move.reason).sort((a, b) => b.lost - a.lost)[0];
    const item = make("li");
    const text = make("p");
    if (worst) text.append(make("strong", `${moveName(worst)}${labelFor(worst).mark} `, labelFor(worst).tone), worst.reason.text);
    else text.append("No single big mistake.");
    item.append(button(`Against ${game.opponent}`, () => openGame(game), "plain"), text);
    return item;
  }));
  if (added) get("losses-action").replaceChildren(button("Practise these mistakes", () => openView("practice")));
}
