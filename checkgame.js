// Checks every move of a game. This file does the thinking and never touches the page.
import { Chess } from "./chess.js";
import { startEngine, winningChance } from "./engine.js";
import { isSacrifice, playMove, reasonFor } from "./reasons.js";
import { openingAt } from "./openings.js";

export const BIG_MISTAKE = 10; // a move that loses this much winning chance gets explained

// Several engines share the work: each one takes the next position until none are left.
export async function startTeam() {
  const size = Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
  const engines = await Promise.all(Array.from({ length: size }, startEngine));
  return {
    async lookAtAll(fens, tell) {
      const looks = [];
      let next = 0;
      let finished = 0;
      await Promise.all(engines.map(async (engine) => {
        while (next < fens.length) {
          const i = next++;
          looks[i] = await engine.look(fens[i], { lines: 2 });
          tell(++finished, fens.length);
        }
      }));
      return looks;
    },
    stop: () => engines.forEach((engine) => engine.stop()),
  };
}

export function readGameText(pgn) {
  const board = new Chess();
  try {
    board.loadPgn(pgn);
  } catch {
    throw new Error("This doesn't look like a complete game. Copy the whole PGN and paste it again.");
  }
  const moves = board.history({ verbose: true });
  if (!moves.length) throw new Error("This game has no moves.");
  return { moves, about: board.getHeaders() };
}

// How close a player was to the engine's moves, from 0 to 100. The formula is the one Lichess publishes.
function accuracy(moves) {
  if (!moves.length) return null;
  const each = moves.map((move) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * move.lost) - 3.1669)));
  return Math.round(each.reduce((sum, value) => sum + value, 0) / each.length);
}

function phaseOf(move) {
  const pieces = move.after.split(" ")[0].replace(/[^nbrq]/gi, "").length;
  if (pieces <= 6) return "endgame";
  return Number(move.after.split(" ")[5]) <= 10 ? "opening" : "middle";
}

// "colour" is the side the reader played, or null when they are only watching.
export async function checkGame(pgn, colour, team, tell = () => {}) {
  const { moves, about } = readGameText(pgn);
  const looks = await team.lookAtAll([moves[0].before, ...moves.map((move) => move.after)], tell);

  let opening = "";
  let inBook = true;
  const checked = moves.map((move, i) => {
    const before = looks[i]; // seen by the player who is about to move
    const after = looks[i + 1]; // seen by the other player
    const best = winningChance(before[0]);
    const chance = 100 - winningChance(after[0]);
    const isBest = before[0].move === move.lan;

    const name = openingAt(move.after);
    inBook = inBook && name !== undefined;
    if (inBook && name) opening = name;

    const result = {
      number: Number(move.before.split(" ")[5]),
      colour: move.color === "w" ? "white" : "black",
      san: move.san, lan: move.lan, from: move.from, to: move.to,
      before: move.before, after: move.after,
      chance,
      white: move.color === "w" ? chance : 100 - chance, // White's chance, for the graph
      lost: isBest ? 0 : Math.max(0, best - chance),
      ahead: before[1] ? best - winningChance(before[1]) : 0,
      isBest,
      isBook: inBook,
      isEasy: !before[1] || move.san.endsWith("#") || (move.captured && moves[i - 1]?.captured && moves[i - 1].to === move.to),
      isSacrifice: isSacrifice(move),
      best: before[0].move,
      bestSan: playMove(move.before, before[0].move).played.san,
      bestChance: best,
      reply: after[0].move,
      phase: phaseOf(move),
    };
    if (result.lost >= BIG_MISTAKE) {
      const other = !colour ? (move.color === "w" ? "Black" : "White") : result.colour === colour ? "your opponent" : "you";
      result.reason = reasonFor(move, before, after, other);
    }
    return result;
  });

  const side = (name) => checked.filter((move) => move.colour === name);
  return {
    moves: checked, about, opening, colour, pgn,
    accuracy: { white: accuracy(side("white")), black: accuracy(side("black")) },
  };
}
