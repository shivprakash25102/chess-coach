// Draws the chess pieces as simple shapes, so they look the same on every phone.

const BASE_SHAPE = "M11 39h23v-3.5l-3-3H14l-3 3z";
const SHAPES = {
  p: ["M22.5 8.5a5.6 5.6 0 0 1 3.7 9.8h2.3l-2 3.2c.6 5 3 7.500 5 10h-18c2-2.500 4.400-5 5-10l-2-3.200h2.300a5.600 5.600 0 0 1 3.700-9.800z"],
  r: ["M12 8h5v3.500h3.500V8h4v3.500H28V8h5v8.500l-3.500 3V29l2 2.500h-18l2-2.500v-9.500l-3.500-3z"],
  n: ["M15 31.500c0-7 5.500-9 6.500-13.500-2.500 1.500-4 4-7 4.500-2.500.4-4-2-2.600-4.200l5.600-8.300.800-4.500 4.200 3c8 .800 12 8.500 10.500 23z"],
  b: ["M22.5 4.500a2.300 2.300 0 0 1 1.500 4c5.500 4.500 7.500 8.500 7.500 13 0 3.500-2 6-4 7.500l1 2.500h-12l1-2.500c-2-1.500-4-4-4-7.500 0-4.500 2-8.500 7.500-13a2.300 2.300 0 0 1 1.500-4z"],
  q: ["M8 12.500l6 7 1.500-10.500 5 9.500 2-11.500 2 11.500 5-9.500L31 19.500l6-7-5 16.500v2.500H13V29z"],
  k: ["M20.700 4h3.600v3h3v3.400h-3v3c6.500-3 12.200-.4 12.200 5.100 0 5-4.500 7-5.500 13H14c-1-6-5.500-8-5.500-13 0-5.500 5.700-8.100 12.200-5.100v-3h-3V7h3z"],
};

const SVG = "http://www.w3.org/2000/svg";

function drawPart(tag, attributes, parent) {
  const part = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) part.setAttribute(name, value);
  parent.append(part);
  return part;
}

// Draws a position. "upsideDown" puts Black at the bottom, for games played as Black.
function drawPosition(svg, fen, from, to, upsideDown) {
  svg.replaceChildren();
  const spot = (column, row) => (upsideDown ? [7 - column, 7 - row] : [column, row]);
  const name = (column, row) => "abcdefgh"[column] + (8 - row);
  const rows = fen.split(" ")[0].split("/");
  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 8; column++) {
      const [x, y] = spot(column, row);
      const marked = [from, to].includes(name(column, row)) ? " marked" : "";
      drawPart("rect", { x: x * 45, y: y * 45, width: 45, height: 45, class: ((row + column) % 2 ? "dark" : "light") + marked }, svg);
    }
  }
  rows.forEach((line, row) => {
    let column = 0;
    for (const letter of line) {
      if (Number(letter)) {
        column += Number(letter);
        continue;
      }
      const [x, y] = spot(column, row);
      const isWhite = letter === letter.toUpperCase();
      const piece = drawPart("g", { transform: `translate(${x * 45} ${y * 45})`, class: isWhite ? "piece-white" : "piece-black" }, svg);
      for (const shape of [...SHAPES[letter.toLowerCase()], BASE_SHAPE]) drawPart("path", { d: shape }, piece);
      column += 1;
    }
  });
}
