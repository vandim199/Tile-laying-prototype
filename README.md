# Clusters: tile-laying prototype

A pass-and-play 3D prototype of a tile-laying engine game for 2–4 players on one phone or computer. Built with three.js, with no build step.

## Run it

ES modules need a web server, so opening `index.html` straight from disk won't work:

```
python3 -m http.server
```

Then open http://localhost:8000. If GitHub Pages is on for this repo, the same files work there.

## Rules in the prototype

- **One action a turn:** place one tile, or **Work** for +1 coin. Work is always available, so you can never get stuck.
- **Clusters:** tiles of the same type that touch edge to edge, whoever owns them.
- **Start a cluster:** pay 1 coin (the founding fee). The tile gets 2 cubes.
- **Join a cluster:** free. The new tile copies the **lowest stack** in the cluster. Flipped tiles count as 2.
- **Paying cubes:** all the cubes for one cost come from **one cluster**, from anyone's tiles.
- **Empty tiles flip:** the owner scores (clay pit 1, kiln 2), no matter who emptied the tile.

| Tile | Cost | Does |
|---|---|---|
| Clay pit | free (+1 coin to start a cluster) | holds 2 clay |
| Kiln | 3 clay (+1 coin to start a cluster) | holds 2 brick |
| Market | 2 clay | +2 coins, +1 per neighbouring tile; each neighbour's owner gets +1 coin |
| Monument | 3 brick + 2 coins | +5 points; each neighbour's owner gets +1 point |

**End:** when someone reaches 15 points, the round is finished and the most points wins. The game also ends if the board fills up.

## Why the founding fee is a coin

Starting a cluster has to cost something, or nobody would ever join one. Coins are the right currency for it because coins come from Work and Markets, not from clusters. So a player with no clay is never locked out: they Work, then found. Joining stays free, which is the pull toward other people's clusters.

## Tweaking

All the numbers live at the top of `logic.js` (`CONFIG` and `TYPES`): board size, founding fee, stack size, flip points, costs, the point target and an optional cluster cap. `logic.js` has no DOM code, so you can test rules in Node:

```js
import * as L from './logic.js';
const st = L.newGame(2);
L.place(st, 'clay', 24);
```

## Files

- `logic.js`: the rules, pure functions.
- `main.js`: three.js scene, animations, input and HUD.
- `index.html`: layout and styles.
