// Starts the website.
import { start } from "./app.js";
import { openSharedResult } from "./page.js";
import { showFamousGames } from "./review.js";
import { joinFromLink } from "./play.js";
import "./practice.js";
import { showDue } from "./puzzles.js";

showFamousGames();
joinFromLink();
start();
showDue();
openSharedResult();

// Keeps a copy of the site, so it also opens without internet.
if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {}); // some browsers don't allow it, and the site works without it
}
