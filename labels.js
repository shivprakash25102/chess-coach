// Decides what to call each move. This is the file to edit if you want new labels.
// The computer reads from the top and stops at the first line that is true.
//
// "lost" is how much winning chance the move gave away, from 0 to 100.
// "ahead" is how much better the best move is than the second best, from 0 to 100.
// "isBest" is true when the move is the engine's first choice.
// "isSacrifice" is true when the move gives up a piece on purpose.
// "isEasy" is true when there was only one move, or it just takes a piece back.
// "isBook" is true when the move is a known opening move.
//
// "mark" is the sign chess books use. "tone" picks the colour in style.css.

function labelFor(move) {
  if (move.isBook && move.lost < 5) return { name: "Book move", mark: "", tone: "book" };
  if (move.isSacrifice && move.lost < 2 && move.chance >= 50) return { name: "Brilliant move", mark: "!!", tone: "brilliant" };
  if (move.isBest && move.ahead >= 12 && !move.isEasy) return { name: "Great move", mark: "!", tone: "great" };
  if (move.isBest) return { name: "Best move", mark: "", tone: "good" };
  if (move.lost < 2) return { name: "Strong move", mark: "", tone: "good" };
  if (move.lost < 5) return { name: "Fine move", mark: "", tone: "good" };
  if (move.lost < 10) return { name: "Small slip", mark: "?!", tone: "slip" };
  if (move.lost < 20) return { name: "Mistake", mark: "?", tone: "mistake" };
  return { name: "Blunder", mark: "??", tone: "blunder" };
}
