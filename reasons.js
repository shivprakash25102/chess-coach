// Explains why a move was bad, using only facts it can check on the board.
import { Chess } from "./chess.js";
import { winningChance } from "./engine.js";

const NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

// These are the kinds of mistake. The words are shown when several games are checked together.
export const KINDS = {
  mate: "Allowing checkmate",
  fork: "Walking into a double attack",
  loose: "Leaving a piece unprotected",
  loss: "Losing pieces in an exchange",
  later: "Losing pieces a few moves later",
  missedMate: "Missing a checkmate",
  missedWin: "Missing a chance to win material",
  other: "Slowly getting a worse position",
};

export function playMove(fen, move) {
  const board = new Chess(fen);
  const played = board.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] });
  return { board, played };
}

// How many points the side to move wins on this square, if both sides keep taking back.
export function winsOn(fen, square) {
  const takes = new Chess(fen).moves({ verbose: true })
    .filter((move) => move.to === square && move.captured)
    .sort((a, b) => WORTH[a.piece] - WORTH[b.piece])[0];
  if (!takes) return 0;
  return Math.max(0, WORTH[takes.captured] - winsOn(takes.after, square));
}

// How many points a capture really wins, after the other side takes back.
const winsBy = (move) => (move.captured ? WORTH[move.captured] - winsOn(move.after, move.to) : 0);

// Follows the engine's line and counts the points the side to move has won when the captures stop.
function pointsWon(fen, line) {
  const board = new Chess(fen);
  const me = board.turn();
  let points = 0;
  let settled = 0;
  for (const move of line.slice(0, 10)) {
    const played = board.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] });
    points += (played.color === me ? 1 : -1) * (played.captured ? WORTH[played.captured] : 0);
    if (!played.captured) settled = points;
  }
  return settled;
}

// A sacrifice gives up at least two points more than it takes.
export function isSacrifice(move) {
  const taken = move.captured ? WORTH[move.captured] : 0;
  return move.piece !== "k" && move.piece !== "p" && winsOn(move.after, move.to) - taken >= 2;
}

// Big pieces that the piece on this square attacks, biggest first.
function attackedBy(board, square, color) {
  const victim = color === "w" ? "b" : "w";
  return board.board().flat()
    .filter((piece) => piece && piece.color === victim && "kqr".includes(piece.type))
    .filter((piece) => board.attackers(piece.square, color).includes(square))
    .map((piece) => piece.type)
    .sort((a, b) => "kqr".indexOf(a) - "kqr".indexOf(b));
}

const inMoves = (n) => (n === 1 ? "in one move" : `in ${n} moves`);

// "move" is the bad move. "before" and "after" are what the engine said before and after it.
// "other" is what to call the player who benefits, like "your opponent".
export function reasonFor(move, before, after, other = "your opponent") {
  const reply = after[0].move && playMove(move.after, after[0].move);

  if (reply?.board.isCheckmate()) return { kind: "mate", text: `It allows checkmate with ${reply.played.san}.` };
  if (after[0].mate > 0) return { kind: "mate", text: `It lets ${other} force checkmate ${inMoves(after[0].mate)}, starting with ${reply.played.san}.` };
  if (before[0].mate > 0) {
    const missed = playMove(move.before, before[0].move).played.san;
    return { kind: "missedMate", text: `It misses a forced checkmate ${inMoves(before[0].mate)}, starting with ${missed}.` };
  }

  if (reply) {
    const { board, played } = reply;
    const attacked = attackedBy(board, played.to, played.color);
    const isSafe = winsOn(board.fen(), played.to) === 0;
    if (attacked.length >= 2 && isSafe) {
      const taking = played.captured ? `takes the ${NAMES[played.captured]} and ` : "";
      return {
        kind: "fork",
        text: `It allows ${played.san}, which ${taking}attacks the ${NAMES[attacked[0]]} and ${NAMES[attacked[1]]} at the same time.`,
      };
    }
    if (played.captured && winsBy(played) >= 1) {
      const piece = `${NAMES[played.captured]} on ${played.to}`;
      const defenders = new Chess(move.after).attackers(played.to, move.color);
      return defenders.length
        ? { kind: "loss", text: `It allows ${played.san}, which wins material: the ${piece} isn't protected enough.` }
        : { kind: "loose", text: `It leaves the ${piece} unprotected, and ${played.san} takes it.` };
    }
  }

  const amount = (points) => (points === 1 ? "a pawn" : "material");
  const taken = move.captured ? WORTH[move.captured] : 0;
  const lost = pointsWon(move.after, after[0].line) - taken;
  if (reply && lost >= 1) return { kind: "later", text: `After ${reply.played.san} it soon loses ${amount(lost)}.` };

  const best = before[0].move && playMove(move.before, before[0].move).played;
  if (best?.captured && winsBy(best) >= 1) {
    return { kind: "missedWin", text: `It misses ${best.san}, which wins ${best.captured === "p" ? "a pawn" : `the ${NAMES[best.captured]}`}.` };
  }
  const missed = pointsWon(move.before, before[0].line);
  if (missed >= 1 && missed > taken) return { kind: "missedWin", text: `It misses ${best.san}, which soon wins ${amount(missed)}.` };
  const from = Math.round(winningChance(before[0]));
  const to = Math.round(100 - winningChance(after[0]));
  return { kind: "other", text: `The winning chance drops from ${from}% to ${to}%${reply ? `, and the best answer is ${reply.played.san}` : ""}.` };
}
