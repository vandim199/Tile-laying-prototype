# Clusters: tile-laying prototype

A pass-and-play 3D prototype of a tile-laying engine game for 2–4 players on one phone or computer. Built with three.js, with no build step.

## Run it

ES modules need a web server, so opening `index.html` straight from disk won't work:

```
python3 -m http.server
```

Then open http://localhost:8000. If GitHub Pages is on for this repo, the same files work there.

## Rules in the prototype (v2)

- **One action a turn:** place one tile, or **Work** for +1 coin. Work is always available, so you can never get stuck.
- **Clusters:** tiles of the same type that touch edge to edge, whoever owns them.
- **Start a cluster:** pay 1 coin. The tile gets 2 cubes.
- **Join a cluster:** free. The tile copies the **lowest stack** in the cluster, and **crowns count as 0**. A crowned cluster gives no cubes, but joining it still adds your tile to its scoring. The start menu toggles between copying the **highest** stack (now the default) and the lowest.
- **Buy from what you touch:** a tile's cube cost can only be paid from clusters that the new tile touches, using anyone's tiles there.
- **Hidden crown sides:** every clay pit and kiln hides 0, 1 or 2 crowns underneath (equal odds; `crownOdds` in `CONFIG`). You peek at your next tile of each type before placing it, shown on the tile card.
- **Drained tiles flip to their crown side.** A menu toggle (for A/B testing) decides whether the count shows straight away or stays hidden until the end, when everything is revealed. A tile placed with 0 cubes never flips, because crowns only come from use.
- **Walls:** any tile blocks a space. Box a cluster in and nobody else can join it.

| Tile | Cost | Does |
|---|---|---|
| Clay pit | free (+1 coin to start a cluster) | holds clay |
| Kiln | 3 clay from touching clay pits (+1 coin to start a cluster) | holds brick |
| Market | 2 clay from touching clay pits | +2 coins, +1 per neighbouring tile |
| Monument | 3 brick from touching kilns + 2 coins | +2 crowns to every cluster it touches |

**Scoring, like Kingdomino:** at the end, every clay and kiln cluster scores each player **(their tiles in it) × (crowns in it)**. The star in the top bar counts the crowns everyone can see. `+?` means hidden crowns are still to come.

**End:** after 12 rounds, or when the board is full.

## Tweaking

All the numbers live at the top of `logic.js` (`CONFIG` and `TYPES`): board size, number of rounds, founding fee, stack size, costs and monument crowns. `logic.js` has no DOM code, so you can test rules in Node:

```js
import * as L from './logic.js';
const st = L.newGame(2);
L.place(st, 'clay', 24);
```

## Files

- `logic.js`: the rules, pure functions.
- `main.js`: three.js scene, animations, input and HUD.
- `index.html`: layout and styles.
