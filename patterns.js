// Looks for the reasons behind the losses. Each function returns
// { size, headline, advice } or null when it finds nothing worth saying.
// The biggest "size" is shown first. Add your own pattern, then put it in PATTERNS.

const percent = (part, whole) => Math.round((100 * part) / whole);

function middle(numbers) {
  const sorted = [...numbers].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function colourPattern(games) {
  const share = (colour) => {
    const mine = games.filter((game) => game.colour === colour);
    if (mine.length < 15) return null; // too few games to compare
    return percent(mine.filter((game) => game.result === "won").length, mine.length);
  };
  const white = share("white");
  const black = share("black");
  if (white === null || black === null || Math.abs(white - black) < 10) return null;
  const weak = white < black ? "White" : "Black";
  return {
    size: Math.abs(white - black),
    headline: `You win ${white}% with White and ${black}% with Black.`,
    advice: `Pick one simple opening with ${weak} and play only that for your next 20 games.`,
  };
}

function clockPattern(games) {
  const losses = games.filter((game) => game.result === "lost");
  const outOfTime = losses.filter((game) => game.how === "timeout").length;
  if (losses.length >= 10 && outOfTime / losses.length >= 0.25) {
    return {
      size: percent(outOfTime, losses.length),
      headline: `You ran out of time in ${outOfTime} of your ${losses.length} losses.`,
      advice: "Play a longer time control, or one that adds seconds after each move.",
    };
  }
  const clocks = losses.map((game) => game.clock).filter((clock) => clock !== null);
  if (clocks.length < 10) return null;
  const left = Math.round(middle(clocks) * 100);
  if (left < 40) return null;
  return {
    size: left,
    headline: `When you lose, you usually still have ${left}% of your time left.`,
    advice: "Before each move, look at every check and capture your opponent could play next.",
  };
}

function openingPattern(games) {
  const worst = openingTable(games)
    .filter((row) => row.games >= 5 && row.lost / row.games >= 0.5)
    .sort((a, b) => b.lost / b.games - a.lost / a.games || b.games - a.games)[0];
  if (!worst) return null;
  return {
    size: percent(worst.lost, worst.games) - 20,
    headline: `You lost ${worst.lost} of ${worst.games} games in the ${worst.name}.`,
    advice: "Open two of those losses on the board and find the first move where things went wrong.",
  };
}


function afterLossPattern(games) {
  // games[0] is the newest, so games[i] was played right after games[i + 1].
  const next = games.filter((game, i) => games[i + 1]?.result === "lost");
  if (next.length < 15) return null; // too few games to be sure
  const lost = next.filter((game) => game.result === "lost").length;
  const share = percent(lost, next.length);
  if (share < 50) return null; // not a problem
  return {
    size: share,
    headline: `After a loss, you lose the next game ${share}% of the time.`,
    advice: "Take a 10-minute break after a loss before you play again.",
  };
}


const PATTERNS = [clockPattern, colourPattern, openingPattern, afterLossPattern];


function findPatterns(games) {
  return PATTERNS.map((pattern) => pattern(games))
    .filter(Boolean)
    .sort((a, b) => b.size - a.size);
}

function openingTable(games) {
  const table = {};
  for (const game of games) {
    const row = (table[game.opening] ??= { name: game.opening, games: 0, lost: 0 });
    row.games += 1;
    if (game.result === "lost") row.lost += 1;
  }
  return Object.values(table).sort((a, b) => b.games - a.games);
}
