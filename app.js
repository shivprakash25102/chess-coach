// Switches between the parts of the site: My games, Play, Practice, and one checked game.
const VIEWS = ["games", "play", "practice", "review"];
const whenOpened = {};
const scrolled = {}; // how far down each part was, so coming back is easy
let current = "games";

export const get = (id) => document.getElementById(id);

export function make(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text; // textContent keeps names from being read as code
  if (className) element.className = className;
  return element;
}

export function button(text, onclick, className) {
  const element = make("button", text, className);
  element.type = "button";
  element.onclick = onclick;
  return element;
}

// Browsers can refuse to save things, for example in a private window. The site then works without saving.
export const saved = {
  read(name, otherwise) {
    try {
      return JSON.parse(localStorage.getItem("chess-coach-" + name)) ?? otherwise;
    } catch {
      return otherwise;
    }
  },
  write(name, value) {
    try {
      localStorage.setItem("chess-coach-" + name, JSON.stringify(value));
    } catch { /* not saved */ }
  },
};

export function onOpen(view, action) {
  whenOpened[view] = action;
}

export function openView(view) {
  if (location.hash === "#" + view) showView();
  else location.hash = view;
}

function showView() {
  let view = location.hash.slice(1);
  if (!VIEWS.includes(view)) view = "games";
  scrolled[current] = scrollY;
  current = view;
  for (const name of VIEWS) get(name).hidden = name !== view;
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === "#" + view) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  whenOpened[view]?.();
  scrollTo(0, view === "review" ? 0 : scrolled[view] ?? 0);
}

addEventListener("hashchange", showView);

// Called once by main.js, when every part of the site is ready.
export function start() {
  showView();
}
