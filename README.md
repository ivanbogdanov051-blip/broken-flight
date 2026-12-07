# Broken Flight

Multiplayer ragdoll jetpack chaos in the browser. You are a stack of boxes with a jetpack that is far too strong. Smash through buildings, grab what falls out, and build a base that keeps your loot safe from bots and other players.

- 430 items, 225 walls, 75 traps, 200 destructible structures
- Full ragdolls: crash too hard and you go limp, and the jetpack still works while you do
- Buildings collapse when you knock out what holds them up
- One public world that everyone joins automatically
- No build step, no server, no accounts

## Play locally

```
npm start
```

Then open http://localhost:8080. (Any static file server works. Opening `index.html` directly does not, because browsers block modules on `file://`.)

## Publish on GitHub Pages

1. Push this folder to a GitHub repository.
2. In the repository, open **Settings → Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`.
3. Share the link. Everyone who opens it lands in the same world.

Add `?room=anything` to the link for a separate private world.

## Controls

| Key | Action |
| --- | --- |
| WASD | Move |
| Space | Jump, hold for the jetpack |
| Shift | Sprint on the ground, boost in the air |
| Left click | Hit, build, wear or eat what you hold |
| Right click | Throw what you hold |
| E | Pick up, open doors and chests (hold to pick a lock) |
| F | Hold to vacuum up nearby loot |
| B / R | Build mode (single, row, stack, room, house) / rotate |
| X | Take back something you built |
| C | Ground slam |
| G | Go limp |
| Q | Drop |
| V / T | Emotes / chat |
| 1–0, wheel | Pick a slot (press a number twice for the second row) |
| Tab / Esc | Inventory / settings |

## Rules

- You carry 20 objects. When you die or leave, all of them fall to the floor.
- Chests hold 30 objects and are the only safe storage. You respawn next to your most valuable one.
- Others can pick the lock on your chest or smash it. You get an alarm either way.
- Harmful traps ignore their owner.
- Damaged city buildings repair themselves after about four minutes when nobody is near. Player bases do not.

## How multiplayer works

There is no game server. The first player's browser hosts the world, and the others connect to it with [PeerJS](https://peerjs.com), using its free public broker to find each other. If the host leaves, another player takes over within a few seconds.

Every player's browser keeps a copy of all bases and chests. When someone joins, their copy is merged into the live world, so a base survives as long as at least one person who has seen it comes back. Bases are not stored in the cloud: if you clear your browser data and nobody else remembers your base, it is gone. To keep the world running around the clock, leave the game open in a tab on any computer.

Because players host each other, a determined cheater can cheat. A world holds about 20 players; extra players go to a second one.

## Code

| File | What it does |
| --- | --- |
| `js/catalog.js` | Every item, wall and trap: shape, stats, rarity |
| `js/structures.js` | The 200 buildings |
| `js/world.js` | Building pieces, loose items, destruction, saving |
| `js/actor.js` | Movement, crashing, ragdolls, animation |
| `js/combat.js` | Hitting, throwing, explosions, traps |
| `js/bots.js` | Bot behavior |
| `js/net.js` | Hosting, joining, syncing |
| `js/player.js` | Input, camera, inventory, building |
| `js/render.js`, `js/fx.js` | Graphics and particles |

`lib/` contains bundled copies of [three.js](https://threejs.org) (MIT), [Rapier](https://rapier.rs) (Apache-2.0) and [PeerJS](https://peerjs.com) (MIT). To upgrade them, run `npm install` and `npm run vendor`.
