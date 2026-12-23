# Broken Flight in IU Arena

`arena/index.html` is the original game in one file, built by `scripts/build-arena.mjs` from the same `index.html`, `css/`, `js/` and `lib/`. Graphics, rules, items, buildings, bots, shop, chests, stealing, handing things over, teleport requests and duels are the same code. Checked against the guide of IU: v1, c17685eae7877bd2.

```
npm install                     once
npx playwright install chromium once
npm run release                 builds and runs all tests
npm run check:arena             does arena/index.html still belong to the sources?
```

## What differs

| Website | IU Arena | Why |
| --- | --- | --- |
| `js/host.js`: storage of the browser, a worker keeps time | `js/arena/host.js`: `IUArena.storage`, a timer | no other storage and no workers there |
| `lib/peer.js`: PeerJS | `js/arena/peer.js`: `iu.Peer` in a room from `iu.join({limit: 16})` | no outside connections |
| `lib/rapier.js`: physics as WebAssembly | `lib/rapier-js.js`: the same engine as JavaScript, same numbers, slower | the script rules in the test page of IU forbid WebAssembly |
| typed names and chat | call signs and ten ready phrases | children see what others write |
| `?room=name` | button "Private world" with a code from `iu.roomCode()` | there is no address line |
| install as an app, icons, manifest | left out | not possible in the frame |

## Playing together

`js/net.js` is the same file on both sites: 16 seats, everybody is connected to everybody (120 pairs), one browser is the referee, the job moves on, and all others check it (`js/guard.js`). On the web players find each other by numbered seats, in Arena the room says who is there. In Arena a player enters the room with the first press on Fly. When the connection is lost, the game goes on with bots, and joins the shared world again afterwards. `js/arena/peer.js` packs what is said within a moment into one packet, replaces an old position by the newer one, and cuts anything above 16,000 characters into numbered parts.

Every text from others is only shown if the game itself could have written it.

## Progress

`progress.v1` holds the world with your base, chests and coins, sealed and counted. An old tab cannot overwrite a newer save. Settings of phones and computers are separate entries. The backpack is not saved, on neither site: what counts is what is in a chest.

## What is not proven by a server

The website has no server, and neither has this version. Coins, purchases, items and knock-outs are decided by the referee, a browser of one of the players, and checked by the other browsers. That is the design of the game, but it is not a confirmation by IU: do not use these numbers for rankings or prizes in Arena. If IU wants that, its server would have to decide:

| Command | Check | Against doing it twice |
| --- | --- | --- |
| `take`, `its` (pick up, drop) | the item exists or is carried; distance; free slot | an item id exists once |
| `buy`, `sell` | the offer is on sale now; price; balance; owned; not in a fight | one number per request; balance and item change together |
| `cput`, `cget`, `pick` (chests) | owner, or lock picked for 3.5 s; distance; 30 slots | the item moves, it is never copied |
| `spawn` | a kit only without a chest | once per life number |
| `hit`, `boom`, `kill` | reach, strength, pause between hits | one number per hit |

## Open points

- All tests use a local imitation of the room and of `iu.Peer` (`qa/arena-env.cjs`). The real service was not available.
- With 16 players each browser sends about 100 small packets a second over its 15 lines. The guide names 20 messages a second as a guideline; with two players it is about 13. Only the real service shows whether a full room is accepted.
