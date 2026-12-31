// Connects the page to games.js and patterns.js.

const get = (id) => document.getElementById(id);
const HOW = {
  checkmated: "by checkmate", resigned: "by resigning", timeout: "on time", abandoned: "by leaving the game",
  agreed: "by agreement", repetition: "by repetition", stalemate: "by stalemate",
  insufficient: "with too few pieces left", "50move": "by the 50-move rule", timevsinsufficient: "on time, with too few pieces left",
};

function make(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text; // textContent keeps names from being read as code
  if (className) element.className = className;
  return element;
}

function say(text, isProblem = false) {
  get("message").textContent = text;
  get("message").classList.toggle("problem", isProblem);
}

function describe(game) {
  const colour = game.colour === "white" ? "White" : "Black";
  const verb = { won: "Won", lost: "Lost", drew: "Drew" }[game.result];
  let text = `${verb} with ${colour} against ${game.opponent}`;
  if (HOW[game.how]) text += `, ${HOW[game.how]}`;
  text += `. ${game.opening}.`;
  if (game.clock !== null) text += ` You had ${Math.round(game.clock * 100)}% of your time left.`;
  return text;
}

function showBoard(games) {
  const board = get("board");
  board.replaceChildren();
  get("detail").textContent = "Tap a square to see that game and check its moves.";
  for (const game of games) {
    const square = make("button", game.result === "drew" ? "½" : "", `square ${game.colour}`);
    square.type = "button";
    square.setAttribute("aria-label", describe(game));
    square.setAttribute("aria-pressed", "false");
    if (game.result === "lost") square.append(make("b", "♚", "fallen"));
    square.onclick = () => {
      board.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
      square.setAttribute("aria-pressed", "true");
      const link = make("a", "See this game on Chess.com");
      link.href = game.address;
      link.target = "_blank";
      link.rel = "noopener";
      const checkMoves = make("button", "Check every move");
      checkMoves.type = "button";
      checkMoves.onclick = () => reviewGame({
        pgn: game.pgn,
        colour: game.colour,
        title: `You against ${game.opponent}`,
      });
      get("detail").replaceChildren(make("p", describe(game)), checkMoves, link);
    };
    board.append(square);
  }
}

function showResult(username, games) {
  const count = (result) => games.filter((game) => game.result === result).length;
  get("title").textContent = `${username}: ${count("won")} won, ${count("lost")} lost, ${count("drew")} drawn`;

  const patterns = findPatterns(games);
  if (games.length < 15) {
    patterns.splice(0, patterns.length, {
      headline: `Only ${games.length} games found.`,
      advice: "Play at least 15 games, then check again. Patterns need more games to show up.",
    });
  } else if (!patterns.length) {
    patterns.push({
      headline: "No strong pattern in these games.",
      advice: "Your losses are spread evenly. Open a few of them on the board to look for one yourself.",
    });
  }
  get("findings").replaceChildren(...patterns.map((pattern) => {
    const item = make("li");
    item.append(make("strong", pattern.headline), make("span", pattern.advice));
    return item;
  }));

  showBoard(games);
  get("openings").replaceChildren(...openingTable(games).slice(0, 6).map((row) => {
    const line = make("tr");
    line.append(make("td", row.name), make("td", String(row.games)), make("td", String(row.lost)));
    return line;
  }));

  get("result").hidden = false;
  get("title").focus({ preventScroll: true });
  get("result").scrollIntoView({
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
  });
}

let latestSearch = 0;
async function check(username) {
  const thisSearch = ++latestSearch;
  if (!username) return say("Type a username first.", true);
  get("result").hidden = true;
  say("Getting your games...");
  try {
    const games = await latestGames(username, (found) => {
      if (thisSearch === latestSearch) say(`Getting your games... ${found} so far`);
    });
    if (thisSearch !== latestSearch) return; // a newer search has started
    if (!games.length) return say("This player has no finished games yet.", true);
    say(`Checked ${games.length} games.`);
    history.replaceState(null, "", "?player=" + encodeURIComponent(username));
    showResult(username, games);
  } catch (error) {
    if (thisSearch === latestSearch) say(error.message, true);
  }
}

get("form").onsubmit = (event) => {
  event.preventDefault();
  check(get("username").value.trim());
};

get("share").onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    get("share").textContent = "Link copied";
  } catch {
    get("share").textContent = "Copy the address at the top of your browser";
  }
  setTimeout(() => (get("share").textContent = "Copy link to this result"), 3000);
};

// A link like ...?player=Shiv9269 opens straight on that player's result.
const shared = new URLSearchParams(location.search).get("player");
if (shared) {
  get("username").value = shared;
  check(shared);
}
