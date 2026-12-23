# Broken Flight: how to work on it

- The original is the multiplayer game in the root folder (`index.html`, `js/`), published by GitHub Pages from `main`. There is no build step for it.
- `arena/index.html` is the same game packed for IU Arena. It is generated: never edit it by hand, never make a second game or cheaper graphics for it. Only `js/arena/` and `scripts/build-arena.mjs` differ.
- After every change to `index.html`, `css/`, `js/` or `lib/`: run `npm run release` (builds the Arena file and runs all tests, a few minutes), then commit the sources and `arena/index.html` together.
- An ordinary `git push` does not build anything. If the build was forgotten, Arena keeps the old game: `npm run check:arena` says so.
- Compare with a clean copy of an older commit: `ORIGINAL=<folder> node qa/parity.cjs`.
- Rules for Arena: https://iuarena.org/students/studio/guide/v1/ru.md. Details and open points: `ARENA.md`.
