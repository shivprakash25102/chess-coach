# Chess Coach: why do I keep losing?

**Try it: https://shivprakash25102.github.io/chess-coach/**

A free website that shows chess players why they lose, and lets them practise their own mistakes. It works on phones and computers, with nothing to install and no account.

![A checked game: the board on the left, the game with notes on the right](screenshot.png)

## What it does

- **My games.** Type a Chess.com or Lichess username. The site reads the last 100 games and finds patterns, such as losing right after a loss.
- **Check a game.** The Stockfish engine checks every move, marks it like a chess book does (!!, !, ?!, ?, ??) and says why it was bad.
- **Practice.** Each big mistake becomes a puzzle. A solved puzzle comes back after 1, 3, 7 and 21 days.
- **Play.** Play the computer at six levels, a friend on the same device, or a friend through a link. The coach can warn you before you blunder.

## How it works

There is no server. Everything runs in the visitor's browser.

| File | What it does |
|---|---|
| `games.js` | Gets games from the public Chess.com and Lichess lists |
| `patterns.js` | Finds patterns in 100 games |
| `engine.js` | Talks to Stockfish, which runs in a Web Worker so the page stays smooth |
| `checkgame.js` | Checks a whole game, with up to 3 engines sharing the positions |
| `labels.js` | Decides if a move is brilliant, a mistake or a blunder |
| `reasons.js` | Explains why a move was bad, using facts from the board |
| `puzzles.js`, `practice.js` | Save mistakes and bring them back as puzzles |
| `play.js`, `friend.js` | Games against the computer and friends |
| `board.js` | The board: tap, drag or keyboard |
| `review.js`, `page.js`, `app.js` | The pages |

**How a move gets its mark.** The engine scores the position before and after the move. Each score becomes a chance of winning, from 0 to 100. If a move loses 20 or more, it is a blunder.

## Run it on your computer

```
git clone https://github.com/shivprakash25102/chess-coach
cd chess-coach
python3 -m http.server
```

Then open http://localhost:8000

## Limits

- The engine thinks for up to half a second on each position, so its marks can differ a little from other sites.
- Playing with a friend uses the free PeerJS service to connect. Some office and college networks block such connections.
- Puzzles are saved only in the browser where you made them.

## Credits

Made by Shiv Prakash Upadhyay with help from Claude, an AI assistant. The engine, pieces, fonts and other free parts are listed in [licences.txt](licences.txt). This site is not connected to or approved by Chess.com or Lichess.
