// Practice: your own mistakes, one at a time. Find a better move than the one you played.
import { get, button, onOpen } from "./app.js";
import { createBoard } from "./board.js";
import { startEngine, winningChance } from "./engine.js";
import { playMove, reasonFor } from "./reasons.js";
import { allPuzzles, duePuzzles, isDone, recordAnswer } from "./puzzles.js";

const CLOSE_ENOUGH = 5; // a move this close to the best one also counts as right

const board = createBoard(get("practice-board"), { onMove: tryMove });
let engine = null;
let puzzle = null;
let state = "asking"; // "asking", "thinking", "wrong" or "done"
let hasMissed = false;
let shown = null; // the move now on the board: { fen, last }

function nextPuzzle() {
  puzzle = duePuzzles()[0] ?? null;
  hasMissed = false;
  shown = null;
  state = "asking";
  get("practice-answer").textContent = "";
  get("practice-answer").className = "";
  draw();
}

function draw(arrows = []) {
  const all = allPuzzles();
  get("practice-empty").hidden = all.length > 0;
  get("practice-table").hidden = all.length === 0;
  if (!all.length) return;

  const due = duePuzzles().length;
  const learned = all.filter(isDone).length;
  get("practice-count").textContent = `${due} to do now, ${all.length - due - learned} coming back later, ${learned} learned.`;

  if (!puzzle) {
    const next = Math.min(...all.filter((one) => !isDone(one)).map((one) => one.due));
    get("practice-board").hidden = true;
    get("practice-title").textContent = "All done for now";
    get("practice-text").textContent = Number.isFinite(next)
      ? `Your next puzzle comes back on ${new Date(next).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}. Check more games to get new ones.`
      : "You learned every puzzle. Check more games to get new ones.";
    get("practice-actions").replaceChildren();
    return;
  }

  get("practice-board").hidden = false;
  get("practice-title").textContent = "Find a better move";
  get("practice-text").textContent = `${puzzle.from}, move ${puzzle.number}. You had ${puzzle.colour === "white" ? "White" : "Black"} and played ${puzzle.played}.`;
  board.show({
    fen: shown?.fen ?? puzzle.fen, last: shown?.last, flipped: puzzle.colour === "black",
    canMove: state === "asking" ? puzzle.colour[0] : "", arrows,
    label: `Puzzle. ${puzzle.colour === "white" ? "White" : "Black"} to move`,
  });

  const actions = [];
  if (state === "wrong") actions.push(button("Try again", () => {
    shown = null;
    state = "asking";
    get("practice-answer").textContent = "";
    draw();
  }));
  if (state === "asking" || state === "wrong") actions.push(button("Show the answer", showAnswer, "plain"));
  if (state === "done") actions.push(button("Next puzzle", nextPuzzle));
  get("practice-actions").replaceChildren(...actions);
}

// Says what is wrong without giving the answer away.
function clue({ kind, text }) {
  if (kind === "missedMate") return "You can force checkmate here.";
  if (kind === "missedWin") return "You can win material here.";
  return text;
}

function answer(text, tone) {
  get("practice-answer").textContent = text;
  get("practice-answer").className = tone;
}

async function tryMove(lan) {
  const owner = puzzle;
  const { played } = playMove(puzzle.fen, lan);
  shown = { fen: played.after, last: [played.from, played.to] };
  state = "thinking";
  answer("Checking your move...", "");
  draw();

  let isRight = lan === puzzle.best;
  let reason = lan === puzzle.playedLan ? `That's the move from the game. ${clue({ kind: puzzle.kind, text: puzzle.reason })}` : "";
  if (!isRight && !reason) {
    try {
      engine ??= await startEngine();
      const before = await engine.look(puzzle.fen);
      const after = await engine.look(played.after);
      if (puzzle !== owner) return;
      const lost = Math.max(puzzle.bestChance, winningChance(before[0])) - (100 - winningChance(after[0]));
      isRight = lost < CLOSE_ENOUGH;
      reason = lost < 10 ? "That's better than the game, but there is something stronger." : clue(reasonFor(played, before, after));
    } catch (error) {
      answer(error.message, "blunder");
      state = "wrong";
      return draw();
    }
  }
  if (isRight) {
    if (!hasMissed) recordAnswer(puzzle, true);
    state = "done";
    answer(lan === puzzle.best ? `Right. ${played.san} is the best move.` : `Right. ${played.san} works. The engine likes ${puzzle.bestSan} a little more.`, "good");
  } else {
    if (!hasMissed) recordAnswer(puzzle, false);
    hasMissed = true;
    state = "wrong";
    answer(`Not ${played.san}. ${reason}`, "blunder");
  }
  draw();
}

function showAnswer() {
  if (!hasMissed) recordAnswer(puzzle, false);
  hasMissed = true;
  shown = null;
  state = "done";
  answer(`The best move is ${puzzle.bestSan}. About ${puzzle.played}, the move you played: ${puzzle.reason[0].toLowerCase()}${puzzle.reason.slice(1)}`, "good");
  draw([{ from: puzzle.best.slice(0, 2), to: puzzle.best.slice(2, 4), tone: "good" }]);
}

onOpen("practice", () => {
  if (!puzzle || state === "done") nextPuzzle();
  else draw();
});
