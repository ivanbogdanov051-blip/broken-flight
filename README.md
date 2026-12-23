# Broken Flight

Multiplayer ragdoll jetpack chaos in the browser. You are a stack of boxes with a jetpack that is far too strong. Smash through buildings, grab what falls out, and build a base that keeps your loot safe from bots and other players.

- 13,460 items (673 kinds in 20 materials, each kind with its own ability), 225 walls, 75 traps, 200 destructible structures
- Teleport requests: ask another player if you may come to them, and appear right next to them if they say yes
- Every kind of item has its own ability: the grappling hook pulls you to walls, the wand trades places with someone, the keyboard undoes your last 4 seconds
- Play in first or third person and switch at any time
- Every material changes what an item does, and worn items have abilities of their own
- A shop where you sell loot for coins and buy new things
- Full ragdolls: crash too hard and you go limp, and the jetpack still works while you do
- Buildings collapse when you knock out what holds them up
- One public world that everyone joins automatically
- Nobody owns the world, and every browser checks the others for cheating
- Works with keyboard and mouse, or on phones and tablets
- Can be installed as an app on computers and phones, and starts without internet (with bots only)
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

## IU Arena

`arena/index.html` is the same game packed into one file for IU Arena. It is built from the same sources. `npm run release` builds it and checks both versions; commit the file together with every change to the game. What differs is written down in [ARENA.md](ARENA.md).

## Controls

| Key | Action |
| --- | --- |
| WASD | Move |
| Space | Jump, hold for the jetpack |
| Shift | Sprint on the ground, boost in the air |
| Left click | Use what you hold: hit, shoot, throw a bomb, build, wear or eat |
| R | Ability of the item you hold (bare hands have one too). The line above your health says what it does |
| Y | Switch between first and third person |
| Z | Ability of what you wear: uses the next one that is ready (to choose one, select it in your bar and press R) |
| Right click | Throw what you hold |
| E | Pick up, open doors and chests (hold to pick a lock) |
| F | Hold to vacuum up nearby loot |
| B / R | Build mode (single, row, stack, room, house) / rotate what you build |
| N | Shop |
| X | Take back something you built |
| H | Teleport to your chest (press again there for your next chest) |
| J | Ask a player if you may teleport to them. When someone asks you: K yes, L no |
| C | Ground slam |
| G | Go limp |
| Q | Drop |
| V / T | Emotes / chat |
| P | Full screen |
| 1–0, wheel | Pick a slot (press a number twice for the second row) |
| Tab / Esc | Inventory / settings |

### On a phone

Left thumb moves (push all the way to sprint), right thumb looks. Dragging on a button also looks around, so you can steer while you hold **Jet** or **Boost**. Tap a slot to hold that item. The blue button is the ability of what you hold, **Home** takes you to your chest, and **View** switches between first and third person. Hold **Grab** to vacuum up loot or pick a lock. **Shape** and **Turn** appear when you hold something you can build with. Purple buttons are the abilities of what you wear.

## Install as an app

Press **Install app** on the start screen or in the menu (Chrome and Edge, on computers and Android). On an iPhone or iPad, tap Share, then **Add to Home Screen**. The app always loads the newest version when you are online.

## Materials

| Material | In your hand | When worn |
| --- | --- | --- |
| Wooden | Quick | Jump |
| Stone | Breaks walls | Armor |
| Rusty | Weakens armor | Ram |
| Steel | Longer reach | Armor |
| Rubber | Huge knockback | Soft landings |
| Frozen | Freezes | Fireproof |
| Toxic | Poisons | Poison proof |
| Golden | 20% chance of double damage | Speed |
| Molten | Burns | Freeze proof |
| Cosmic | Lifts targets | Jetpack |
| Glass | Hits very hard, can shatter | Speed |
| Candy | Glues feet down | Heals over time |
| Feather | Super fast | Jump, glide |
| Magnetic | Pulls targets in | Ram |
| Obsidian | Crushes walls | Armor, ram |
| Charged | Cuts jetpacks for a moment | Speed, shock proof |
| Crystal | Special recharges twice as fast | Faster abilities |
| Unstable | Explodes when thrown | A lot of ram |
| Cursed | Steals health | Hits heal you |
| Phantom | Hits through walls and armor | Armor, speed |

Shapes (cubes, spheres, rings, stairs and so on) become big blocks when you place them. Aim at the upper part of a block to stack on it. Press B to switch between building and hitting. Placed shapes keep the effect of their material: molten ones burn intruders, rubber ones bounce, unstable ones explode when they break.

## Rules

- You carry 20 objects. When you die or leave, all of them fall to the floor.
- Chests hold 30 objects and are the only safe storage. You respawn next to your most valuable one.
- You can teleport to your chest at any time, except for 10 seconds after a fight and 30 seconds after stealing from someone else's chest.
- A teleport request follows the same rule. The other player has 20 seconds to say yes; no answer counts as no. Bots answer by themselves.
- Coins are safe when you die. The shop buys at an item's worth, sells at four times that, and has new offers every five minutes. It is closed to you while you cannot teleport home.
- Walls you build are more than three times as strong as the same walls in the city. Wood stops a fast player, steel and obsidian stop nearly everything.
- Others can pick the lock on your chest or smash it. You get an alarm either way.
- Harmful traps ignore their owner.
- Damaged city buildings repair themselves after about four minutes when nobody is near. Player bases do not.

## How multiplayer works

There is no game server and no host who owns the world. Players connect directly to each other with [PeerJS](https://peerjs.com), using its free public broker to find each other, and every browser keeps a full copy of the world.

Some things need one answer, such as who grabbed an item first, so one browser acts as referee. The job moves to another player every five minutes, or within seconds if the referee leaves. Computers are picked before phones.

Every browser also saves all bases and chests. When someone joins, what they remember is added to the live world, so a base survives as long as one person who has seen it comes back. Bases are not stored in the cloud: if you clear your browser data and nobody else remembers your base, it is gone. The world only runs while someone has it open. To keep it running around the clock, leave the game open in a tab on any computer.

A world holds 16 players; extra players go to another one.

## Fair play

- Each player has a secret key in their browser, so nobody can pose as you or open your doors.
- All players share a ledger of who carries what. Items that were never picked up cannot be used, thrown or stored.
- Speed, reach, damage, special attacks, worn abilities, coins, teleporting home or to another player, explosions, lock picking and health are checked by the other players.
- The referee is checked the same way: loot from nowhere or bases broken from afar count as cheating.
- When more than half of the other players catch someone cheating, that player is removed for 30 minutes.
- Saved worlds are sealed. A save that was edited by hand is ignored.

Without a server this cannot be perfect. Aim bots and seeing through walls cannot be detected, several cheaters together can outvote honest players, and a skilled programmer can fake what they did while playing alone.

## Code

| File | What it does |
| --- | --- |
| `js/catalog.js`, `js/objects.js`, `js/extra.js` | Every item, wall and trap: shape, stats, rarity |
| `js/tpa.js` | Teleport requests: the player list and the yes/no question |
| `js/abilities.js` | The ability of every item, one line each (the newest 200 are at the end of `js/extra.js`) |
| `js/structures.js` | The 200 buildings |
| `js/world.js` | Building pieces, loose items, destruction, saving |
| `js/actor.js` | Movement, crashing, ragdolls, animation |
| `js/moves.js` | How every item swings or shoots |
| `js/powers.js` | Makes the abilities work |
| `js/shop.js` | Prices and offers |
| `js/combat.js` | Hitting, throwing, explosions, traps |
| `js/bots.js` | Bot behavior |
| `js/net.js` | Connections, referee, votes, syncing |
| `js/host.js` | Storage and timing of an ordinary web page |
| `js/arena/` | Storage, connection and quick phrases in IU Arena |
| `qa/` | Tests, started by `npm run release` |
| `js/guard.js` | Anti-cheat checks |
| `js/player.js` | Input, camera, inventory, building |
| `js/view.js` | Hands and held item in first person |
| `js/touch.js` | Phone controls |
| `js/render.js`, `js/fx.js` | Graphics and particles |
| `js/install.js`, `sw.js`, `manifest.webmanifest`, `icons/` | Installing as an app, playing without internet |

`lib/` contains bundled copies of [three.js](https://threejs.org) (MIT), [Rapier](https://rapier.rs) (Apache-2.0), [PeerJS](https://peerjs.com) (MIT) and [noble-curves](https://github.com/paulmillr/noble-curves) (MIT). To upgrade them, run `npm install`, `npm run vendor` and `npm run vendor:physics` (the last one turns Rapier into ordinary JavaScript for IU Arena, `lib/rapier-js.js`).
