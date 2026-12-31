// Keeps your own mistakes as puzzles, saved in this browser.
import { get, saved } from "./app.js";
import { BIG_MISTAKE } from "./checkgame.js";

const DAY = 24 * 60 * 60 * 1000;
// After each right answer in a row, a puzzle stays away for longer. After the last one it is done.
const WAIT = [1, 3, 7, 21].map((days) => days * DAY);
const MOST = 300;

export const allPuzzles = () => saved.read("puzzles", []);
function keep(puzzles) {
  saved.write("puzzles", puzzles.slice(-MOST));
  showDue();
}

export const isDone = (puzzle) => puzzle.right >= WAIT.length;
export const duePuzzles = () => allPuzzles()
  .filter((puzzle) => !isDone(puzzle) && puzzle.due <= Date.now())
  .sort((a, b) => a.due - b.due); // the ones you just missed go to the back

// Adds the big mistakes from a checked game. Gives back how many were new.
export function addPuzzles(review, from) {
  if (!review.colour) return 0; // somebody else's game
  const puzzles = allPuzzles();
  const known = new Set(puzzles.map((puzzle) => puzzle.fen));
  const fresh = review.moves
    .filter((move) => move.colour === review.colour && move.lost >= BIG_MISTAKE && move.bestChance >= 20)
    .filter((move) => !known.has(move.before))
    .map((move) => ({
      fen: move.before, best: move.best, bestSan: move.bestSan, bestChance: move.bestChance,
      played: move.san, playedLan: move.lan, number: move.number, colour: move.colour,
      reason: move.reason.text, kind: move.reason.kind, from, right: 0, due: 0,
    }));
  if (fresh.length) keep([...puzzles, ...fresh]);
  return fresh.length;
}

export function recordAnswer(puzzle, wasRight) {
  keep(allPuzzles().map((other) => {
    if (other.fen !== puzzle.fen) return other;
    const right = wasRight ? other.right + 1 : 0;
    return { ...other, right, due: Date.now() + (wasRight ? WAIT[right - 1] : 0) };
  }));
}

// Shows how many puzzles are waiting, next to "Practice" at the top of the page.
export function showDue() {
  const waiting = duePuzzles().length;
  get("due").textContent = waiting ? ` (${waiting})` : "";
}
