// Gets a player's latest games from Chess.com's public game lists.

const BASE = "https://api.chess.com/pub/player/";
const HOW_MANY = 100;
const DRAWS = ["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"];

async function openList(address) {
  let answer;
  try {
    answer = await fetch(address);
  } catch {
    throw new Error("Can't reach Chess.com. Check your internet and try again.");
  }
  if (answer.status === 404) throw new Error("No player has that username. Check the spelling.");
  if (answer.status === 429) throw new Error("Chess.com is busy. Wait one minute and try again.");
  if (!answer.ok) throw new Error("Chess.com didn't send the games. Try again in a few minutes.");
  return answer.json();
}

// How much of the clock was left at this player's last move: 1 = all of it, 0 = none.
function clockLeft(game, colour) {
  const start = parseInt(game.time_control, 10);
  if (!start || game.time_control.includes("/")) return null; // games played over days
  const clocks = [...game.pgn.matchAll(/\[%clk (\d+):(\d+):([\d.]+)\]/g)]
    .map(([, hours, minutes, seconds]) => hours * 3600 + minutes * 60 + Number(seconds));
  // White's times are 1st, 3rd, 5th... and Black's are 2nd, 4th, 6th...
  const mine = clocks.filter((_, i) => i % 2 === (colour === "white" ? 0 : 1));
  if (!mine.length) return null;
  return Math.min(1, mine.at(-1) / start);
}

// ".../openings/French-Defense-Advance-Variation-3...c5" becomes "French Defense".
function openingName(game) {
  const address = game.pgn.match(/\[ECOUrl "[^"]*\/openings\/([^"]+)"\]/);
  if (!address) return "Other";
  const words = decodeURIComponent(address[1]).replace(/-\d+\..*$/, "").split("-");
  const end = words.findIndex((word) => /^(Defense|Opening|Game|Gambit|Attack|System|Countergambit)$/.test(word));
  return words.slice(0, end < 0 ? 3 : end + 1).join(" ");
}

// Keeps only what we need, seen from this player's side.
function readGame(game, player) {
  const colour = game.white.username.toLowerCase() === player ? "white" : "black";
  const me = game[colour];
  const result = me.result === "win" ? "won" : DRAWS.includes(me.result) ? "drew" : "lost";
  return {
    colour,
    result,
    how: me.result,
    rating: me.rating,
    opponent: game[colour === "white" ? "black" : "white"].username,
    clock: clockLeft(game, colour),
    opening: openingName(game),
    address: game.url,
    pgn: game.pgn,
  };
}

// Chess.com keeps one list per month, so start at the newest month.
async function latestGames(username, tellProgress) {
  const player = username.trim().toLowerCase();
  const { archives } = await openList(BASE + encodeURIComponent(player) + "/games/archives");
  const games = [];
  for (const month of archives.reverse()) {
    const list = await openList(month);
    for (const game of list.games.reverse()) {
      if (game.rules === "chess" && game.pgn) games.push(readGame(game, player));
      if (games.length === HOW_MANY) return games;
    }
    tellProgress(games.length);
  }
  return games;
}
