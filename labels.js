// Decides what to call each move. This is the file to edit if you want new labels.
//
// "lost" is how much winning chance the move gave away, from 0 to 100.
// "isBest" is true when the move is the engine's first choice.
// "name" is shown on the page. "tone" picks the colour in style.css.

function labelFor(move) {
  if (move.isBest) return { name: "Best move", tone: "good" };
  if (move.lost < 2) return { name: "Strong move", tone: "good" };
  if (move.lost < 5) return { name: "Fine move", tone: "good" };
  if (move.lost < 10) return { name: "Small slip", tone: "slip" };
  if (move.lost < 20) return { name: "Mistake", tone: "mistake" };
  return { name: "Blunder", tone: "blunder" };
}
