// The chess board used everywhere on the site: 64 buttons, so it works by tapping, dragging and keyboard.
import { Chess } from "./chess.js";

const NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const SVG = "http://www.w3.org/2000/svg";
const FILES = "abcdefgh";

function svg(tag, attributes) {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

export function pieceDrawing(color, type) {
  const drawing = svg("svg", { viewBox: "0 0 45 45", class: "piece", "aria-hidden": "true" });
  drawing.append(svg("use", { href: `#${color}${type}` }));
  return drawing;
}

// A king lying on its side means a lost game.
export function fallenKing() {
  const drawing = svg("svg", { viewBox: "0 0 45 45", class: "fallen", "aria-hidden": "true" });
  drawing.append(svg("use", { href: "#fallen" }));
  return drawing;
}

// "box" is an empty element. "onMove" is called with a move like "e2e4" when the visitor plays one.
export function createBoard(box, { onMove } = {}) {
  box.classList.add("board");
  let shown = null; // what show() was last given
  let game = null;
  let picked = null; // the square of the piece being moved
  let focused = "e2";
  let drag = null;
  let skipClick = false;

  const squares = {};
  for (let i = 0; i < 64; i++) {
    const square = document.createElement("button");
    square.type = "button";
    square.tabIndex = -1;
    box.append(square);
  }
  const arrows = svg("svg", { viewBox: "0 0 8 8", class: "arrows", "aria-hidden": "true" });
  const chooser = document.createElement("div");
  chooser.className = "chooser";
  chooser.hidden = true;
  box.append(arrows, chooser);

  // Where a square is on the screen: column and row, counted from the top left.
  function spot(name) {
    const column = FILES.indexOf(name[0]);
    const row = 8 - Number(name[1]);
    return shown.flipped ? [7 - column, 7 - row] : [column, row];
  }

  const targets = (from) => game.moves({ square: from, verbose: true });

  // Is this a piece the visitor may move now?
  function canPick(name) {
    const piece = game.get(name);
    return Boolean(shown.canMove && piece && piece.color === game.turn() && shown.canMove.includes(piece.color));
  }

  function draw() {
    const buttons = box.querySelectorAll(":scope > button");
    const legal = picked ? targets(picked) : [];
    const king = game.inCheck() && game.findPiece({ type: "k", color: game.turn() })[0];
    for (let i = 0; i < 64; i++) {
      const [column, row] = shown.flipped ? [7 - (i % 8), 7 - Math.floor(i / 8)] : [i % 8, Math.floor(i / 8)];
      const name = FILES[column] + (8 - row);
      const piece = game.get(name);
      const button = buttons[i];
      const target = legal.some((move) => move.to === name);
      squares[name] = button;
      button.dataset.square = name;
      button.className = "square " + ((column + row) % 2 ? "dark" : "light");
      button.classList.toggle("last", Boolean(shown.last?.includes(name)));
      button.classList.toggle("picked", picked === name);
      button.classList.toggle("target", target);
      button.classList.toggle("taking", target && Boolean(piece));
      button.classList.toggle("check", king === name);
      button.classList.toggle("own", canPick(name));
      button.tabIndex = shown.canMove && name === focused ? 0 : -1;
      button.setAttribute("aria-label", piece
        ? `${name}, ${piece.color === "w" ? "white" : "black"} ${NAMES[piece.type]}${target ? ", can be taken" : ""}`
        : `${name}${target ? ", can move here" : ""}`);
      button.dataset.rank = i % 8 === 0 ? 8 - row : "";
      button.dataset.file = i >= 56 ? FILES[column] : "";
      button.replaceChildren(...(piece ? [pieceDrawing(piece.color, piece.type)] : []));
    }
    arrows.replaceChildren(...(shown.arrows ?? []).map(arrow));
  }

  function arrow({ from, to, tone }) {
    const [x1, y1] = spot(from).map((n) => n + 0.5);
    const [x2, y2] = spot(to).map((n) => n + 0.5);
    const long = Math.hypot(x2 - x1, y2 - y1);
    const [dx, dy] = [(x2 - x1) / long, (y2 - y1) / long];
    const at = (along, aside) => `${x1 + dx * along - dy * aside},${y1 + dy * along + dx * aside}`;
    const neck = long - 0.42;
    return svg("polygon", {
      class: tone,
      points: [at(0.2, 0.08), at(neck, 0.08), at(neck, 0.22), at(long - 0.08, 0), at(neck, -0.22), at(neck, -0.08), at(0.2, -0.08)].join(" "),
    });
  }

  // Slides the piece that just moved from its old square.
  function slide([from, to]) {
    const piece = squares[to].querySelector(".piece");
    if (!piece || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const [x1, y1] = spot(from);
    const [x2, y2] = spot(to);
    piece.animate(
      [{ transform: `translate(${(x1 - x2) * 100}%, ${(y1 - y2) * 100}%)` }, { transform: "none" }],
      { duration: 160, easing: "ease-out" },
    );
  }

  function pick(name) {
    picked = name;
    if (name) focused = name;
    draw();
  }

  function tryMove(from, to) {
    const moves = targets(from).filter((move) => move.to === to);
    if (!moves.length) return false;
    if (moves[0].promotion) choosePiece(moves);
    else finish(moves[0].lan);
    return true;
  }

  function finish(move) {
    chooser.hidden = true;
    picked = null;
    focused = move.slice(2, 4);
    onMove?.(move);
  }

  // A pawn reached the end: ask which piece it becomes.
  function choosePiece(moves) {
    chooser.replaceChildren(...["q", "r", "b", "n"].map((type) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-label", `Turn the pawn into a ${NAMES[type]}`);
      button.append(pieceDrawing(moves[0].color, type));
      button.onclick = () => finish(moves.find((move) => move.promotion === type).lan);
      return button;
    }));
    chooser.hidden = false;
    chooser.firstChild.focus();
  }

  function press(name) {
    if (!shown.canMove) return;
    chooser.hidden = true;
    if (picked && picked !== name && tryMove(picked, name)) return;
    pick(picked === name || !canPick(name) ? null : name);
  }

  box.addEventListener("click", (event) => {
    const name = event.target.closest(".square")?.dataset.square;
    if (!name) return;
    if (skipClick) {
      skipClick = false;
      return;
    }
    press(name);
  });

  // Dragging: the piece follows the finger until it is let go over a square.
  box.addEventListener("pointerdown", (event) => {
    skipClick = false;
    const name = event.target.closest(".square")?.dataset.square;
    if (!name || event.button || !canPick(name)) return;
    drag = { name, x: event.clientX, y: event.clientY, id: event.pointerId, moving: false };
  });
  box.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y];
    if (!drag.moving) {
      if (Math.hypot(dx, dy) < 6) return;
      drag.moving = true;
      box.setPointerCapture(drag.id);
      pick(drag.name);
      drag.piece = squares[drag.name].querySelector(".piece");
      drag.piece.classList.add("dragging");
    }
    drag.piece.style.transform = `translate(${dx}px, ${dy}px)`;
  });
  function drop(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const { moving, name } = drag;
    drag = null;
    if (!moving) return;
    skipClick = true; // the browser sends a click after a drag, and we don't want it
    setTimeout(() => (skipClick = false), 50);
    const under = event.type === "pointerup" && document.elementsFromPoint(event.clientX, event.clientY)
      .find((element) => element.classList.contains("square") && box.contains(element));
    const to = under && under.dataset.square;
    if (!to || to === name || !tryMove(name, to)) draw();
  }
  box.addEventListener("pointerup", drop);
  box.addEventListener("pointercancel", drop);

  box.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (event.key === "Escape") {
      chooser.hidden = true;
      pick(null);
    }
    if (!step || !shown.canMove || !event.target.closest(".square")) return;
    event.preventDefault();
    event.stopPropagation();
    const [column, row] = spot(focused);
    const [x, y] = [Math.max(0, Math.min(7, column + step[0])), Math.max(0, Math.min(7, row + step[1]))];
    squares[focused].tabIndex = -1;
    focused = Object.keys(squares).find((name) => String(spot(name)) === String([x, y]));
    squares[focused].tabIndex = 0;
    squares[focused].focus();
  });

  // Shows a position.
  //   fen:     the position
  //   last:    [from, to] of the last move
  //   flipped: true puts Black at the bottom
  //   canMove: "w", "b" or "wb" for the pieces the visitor may move, or "" for none
  //   arrows:  [{ from, to, tone }]
  //   label:   what a screen reader says about the board
  function show(next, { animate = true } = {}) {
    const isNew = shown?.fen !== next.fen;
    shown = next;
    if (isNew) {
      game = new Chess(next.fen, { skipValidation: true });
      picked = null;
      drag = null;
      chooser.hidden = true;
    }
    box.classList.toggle("still", !next.canMove);
    box.setAttribute("role", next.canMove ? "group" : "img");
    box.setAttribute("aria-label", next.label ?? "Chess board");
    draw();
    if (isNew && animate && next.last) slide(next.last);
  }

  return { show };
}
