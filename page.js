// "My games": asks for a username, then shows the reasons for the losses and every game.
import { get, make, button, onOpen, openView } from "./app.js";
import { reviewGame, losses } from "./review.js";
import { fallenKing } from "./board.js";

const HOW = {
  checkmated: "by checkmate", resigned: "by resigning", timeout: "on time", abandoned: "by leaving the game",
  agreed: "by agreement", repetition: "by repetition", stalemate: "by stalemate",
  insufficient: "with too few pieces left", "50move": "by the 50-move rule", timevsinsufficient: "on time, with too few pieces left",
};
const SITES = { "chess.com": "Chess.com", lichess: "Lichess" };

function say(text, isProblem = false) {
  get("message").textContent = text;
  get("message").classList.toggle("problem", isProblem);
}

function describe(game) {
  const colour = game.colour === "white" ? "White" : "Black";
  const verb = { won: "Won", lost: "Lost", drew: "Drew" }[game.result];
  let text = `${verb} with ${colour} against ${game.opponent}`;
  // When you win, "how" says how you won only on Lichess, so it is left out.
  if (HOW[game.how] && game.result !== "won") text += `, ${HOW[game.how]}`;
  text += `. ${game.opening}.`;
  if (game.clock !== null) text += ` You had ${Math.round(game.clock * 100)}% of your time left.`;
  return text;
}

function openGame(game) {
  reviewGame({ pgn: game.pgn, colour: game.colour, title: `You against ${game.opponent}`, subtitle: describe(game) });
}

function showBoard(games, site) {
  const board = get("board");
  board.replaceChildren();
  get("detail").replaceChildren(make("p", "Tap a square to see that game and check its moves."));
  for (const game of games) {
    const square = make("button", game.result === "drew" ? "½" : "", `game ${game.colour}`);
    square.type = "button";
    square.setAttribute("aria-label", describe(game));
    square.setAttribute("aria-pressed", "false");
    if (game.result === "lost") square.append(fallenKing());
    square.onclick = () => {
      board.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
      square.setAttribute("aria-pressed", "true");
      const link = make("a", `See this game on ${SITES[site]}`);
      link.href = game.address;
      link.target = "_blank";
      link.rel = "noopener";
      get("detail").replaceChildren(make("p", describe(game)), button("Check every move", () => openGame(game)), link);
    };
    board.append(square);
  }
}

function showResult(username, site, games) {
  const count = (result) => games.filter((game) => game.result === result).length;
  get("title").textContent = `${username}: ${count("won")} won, ${count("lost")} lost, ${count("drew")} drawn`;

  let patterns = findPatterns(games);
  if (games.length < 15) {
    patterns = [{
      headline: games.length === 1 ? "Only 1 game found." : `Only ${games.length} games found.`,
      advice: "Play at least 15 games, then check again. Patterns need more games to show up.",
    }];
  } else if (!patterns.length) {
    patterns = [{
      headline: "No strong pattern in these games.",
      advice: "Your losses are spread evenly. Check the moves of your last losses below to find the reason.",
    }];
  }
  get("findings").replaceChildren(...patterns.map((pattern) => {
    const item = make("li");
    item.append(make("strong", pattern.headline), make("span", pattern.advice));
    return item;
  }));

  showBoard(games, site);
  get("openings").replaceChildren(...openingTable(games).slice(0, 6).map((row) => {
    const line = make("tr");
    line.append(make("td", row.name), make("td", String(row.games)), make("td", String(row.lost)));
    return line;
  }));
  losses.offer(games.filter((game) => game.result === "lost").slice(0, 5), openGame);

  get("result").hidden = false;
  get("title").focus({ preventScroll: true });
  get("result").scrollIntoView({
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
  });
}

let latestSearch = 0;
async function check(username, site) {
  const thisSearch = ++latestSearch;
  if (!username) return say("Type a username first.", true);
  get("result").hidden = true;
  say("Getting your games...");
  try {
    const games = await latestGames(username, site, (found) => {
      if (thisSearch === latestSearch) say(`Getting your games... ${found} so far`);
    });
    if (thisSearch !== latestSearch) return; // a newer search has started
    if (!games.length) return say("This player has no finished games yet.", true);
    say(games.length === 1 ? "Checked 1 game." : `Checked ${games.length} games.`);
    const address = new URLSearchParams({ player: username });
    if (site !== "chess.com") address.set("site", site);
    history.replaceState(null, "", "?" + address + location.hash);
    showResult(username, site, games);
  } catch (error) {
    if (thisSearch === latestSearch) say(error.message, true);
  }
}

get("form").onsubmit = (event) => {
  event.preventDefault();
  check(get("username").value.trim(), new FormData(event.target).get("site"));
};

get("share").onclick = async () => {
  const address = location.href.split("#")[0];
  try {
    await navigator.clipboard.writeText(address);
    get("share").textContent = "Link copied";
  } catch {
    get("share").textContent = "Copy the address at the top of your browser";
  }
  setTimeout(() => (get("share").textContent = "Copy link to this result"), 3000);
};

get("paste-form").onsubmit = (event) => {
  event.preventDefault();
  const pgn = get("pgn").value.trim();
  get("paste-message").textContent = pgn ? "" : "Paste a game first.";
  if (!pgn) return;
  reviewGame({ pgn, colour: new FormData(event.target).get("side"), title: "Your pasted game" });
};

get("lost-key").append(fallenKing());

// A link like ...?player=Shiv9269 opens straight on that player's result.
export function openSharedResult() {
  const address = new URLSearchParams(location.search);
  const player = address.get("player");
  if (!player) return;
  const site = address.get("site") === "lichess" ? "lichess" : "chess.com";
  get("username").value = player;
  document.querySelector(`#form input[value="${site}"]`).checked = true;
  check(player, site);
}
