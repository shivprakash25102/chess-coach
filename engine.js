// Talks to Stockfish, the chess engine. It runs beside the page, so the page never freezes.
import { Chess } from "./chess.js";

const FILE = "stockfish-19-lite-single.js";

// Turns an engine score into a chance of winning, from 0 to 100.
export function winningChance({ score, mate }) {
  if (mate !== null) return mate > 0 ? 100 : 0;
  const capped = Math.max(-1000, Math.min(1000, score));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * capped)) - 1);
}

export async function startEngine() {
  const worker = await new Promise((ready, failed) => {
    const starting = new Worker(FILE);
    starting.onerror = () => failed(new Error("The chess engine didn't start. Refresh the page and try again."));
    starting.onmessage = ({ data }) => {
      if (data === "uciok") starting.postMessage("isready");
      if (data === "readyok") ready(starting);
    };
    starting.postMessage("uci");
  });

  const settings = {};
  function set(name, value) {
    if (settings[name] === value) return;
    settings[name] = value;
    worker.postMessage(`setoption name ${name} value ${value}`);
  }

  // The engine can only think about one position at a time, so questions wait in a queue.
  let queue = Promise.resolve();
  function ask(question) {
    queue = queue.then(question);
    return queue;
  }

  // Looks at a position. Gives back the best moves, best first, each with
  //   move:  like "e2e4"
  //   score: in hundredths of a pawn, good for the side to move when above 0
  //   mate:  moves until checkmate, or null. Below 0 means the side to move gets mated.
  //   line:  how the engine thinks the game goes on, starting with this move
  function look(fen, { depth = 14, time = 500, lines = 1 } = {}) {
    const board = new Chess(fen);
    if (board.isCheckmate()) return Promise.resolve([{ move: null, score: -10000, mate: -0.5, line: [] }]);
    if (board.isGameOver()) return Promise.resolve([{ move: null, score: 0, mate: null, line: [] }]);
    return ask(() => new Promise((done) => {
      set("UCI_LimitStrength", false);
      set("Skill Level", 20);
      set("MultiPV", lines);
      const found = [];
      worker.onmessage = ({ data }) => {
        const info = /multipv (\d+) score (cp|mate) (-?\d+) (?!lowerbound|upperbound).* pv (.+)/.exec(data);
        if (info) {
          const value = Number(info[3]);
          const isMate = info[2] === "mate";
          const line = info[4].trim().split(" ").filter((move) => /^[a-h][1-8]/.test(move));
          found[info[1] - 1] = { move: line[0], score: isMate ? Math.sign(value) * 10000 : value, mate: isMate ? value : null, line };
        }
        if (data.startsWith("bestmove")) done(found);
      };
      worker.postMessage("position fen " + fen);
      worker.postMessage(`go depth ${depth} movetime ${time}`);
    }));
  }

  // Picks a move the way a player of this level would.
  function choose(fen, level) {
    if (Math.random() < level.careless) {
      const moves = new Chess(fen).moves({ verbose: true });
      return Promise.resolve(moves[Math.floor(Math.random() * moves.length)].lan);
    }
    return ask(() => new Promise((done) => {
      set("MultiPV", 1);
      set("UCI_LimitStrength", Boolean(level.elo));
      if (level.elo) set("UCI_Elo", level.elo);
      set("Skill Level", level.skill ?? 20);
      worker.onmessage = ({ data }) => {
        if (data.startsWith("bestmove")) done(data.split(" ")[1]);
      };
      worker.postMessage("position fen " + fen);
      worker.postMessage(`go depth ${level.depth} movetime ${level.time}`);
    }));
  }

  return { look, choose, stop: () => worker.terminate() };
}
