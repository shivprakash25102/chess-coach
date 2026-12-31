// Gets a player's latest games from the public game lists of Chess.com and Lichess.

const BASE = "https://api.chess.com/pub/player/";
const HOW_MANY = 100;
const DRAWS = ["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"];

async function openList(address, site = "Chess.com", options) {
  let answer;
  try {
    answer = await fetch(address, options);
  } catch {
    throw new Error(`Can't reach ${site}. Check your internet and try again.`);
  }
  if (answer.status === 404) throw new Error(`No player on ${site} has that username. Check the spelling and the website.`);
  if (answer.status === 429) throw new Error(`${site} is busy. Wait one minute and try again.`);
  if (!answer.ok) throw new Error(`${site} didn't send the games. Try again in a few minutes.`);
  return site === "Lichess" ? answer.text() : answer.json();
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
async function chessComGames(username, tellProgress) {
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

const LICHESS = "https://lichess.org/api/games/user/";
const LICHESS_KINDS = "ultraBullet,bullet,blitz,rapid,classical,correspondence";
const LICHESS_ENDINGS = { mate: "checkmated", resign: "resigned", outoftime: "timeout", timeout: "abandoned", stalemate: "stalemate" };

// Turns a Lichess game into the same shape as readGame, so patterns.js works for both websites.
function readLichessGame(game, player) {
  const colour = game.players.white.user?.name.toLowerCase() === player ? "white" : "black";
  const opponent = game.players[colour === "white" ? "black" : "white"];
  // Clocks are in hundredths of a second: White's, Black's, White's, Black's...
  const mine = (game.clocks ?? []).filter((_, i) => i % 2 === (colour === "white" ? 0 : 1));
  return {
    colour,
    result: !game.winner ? "drew" : game.winner === colour ? "won" : "lost",
    how: LICHESS_ENDINGS[game.status],
    rating: game.players[colour].rating,
    opponent: opponent.user?.name ?? (opponent.aiLevel ? "the Lichess computer" : "an unnamed player"),
    clock: game.clock?.initial && mine.length ? Math.min(1, mine.at(-1) / 100 / game.clock.initial) : null,
    opening: game.opening?.name.split(":")[0] ?? "Other",
    address: "https://lichess.org/" + game.id,
    pgn: game.pgn,
  };
}

// Lichess sends all the games in one answer, with one game on each line.
async function lichessGames(username) {
  const player = username.trim().toLowerCase();
  const address = `${LICHESS}${encodeURIComponent(player)}?max=${HOW_MANY}&perfType=${LICHESS_KINDS}&clocks=true&opening=true&pgnInJson=true`;
  const text = await openList(address, "Lichess", { headers: { Accept: "application/x-ndjson" } });
  return text.split("\n").filter(Boolean).map((line) => JSON.parse(line))
    .filter((game) => game.pgn && game.moves && !["aborted", "noStart", "created", "started"].includes(game.status))
    .map((game) => readLichessGame(game, player));
}

function latestGames(username, site, tellProgress) {
  return site === "lichess" ? lichessGames(username) : chessComGames(username, tellProgress);
}
