# Open Game Shelf

Account-free games for the web, installable PWA and [native projects](MOBILE.md). No game service or relay. Use Node 22+, `npm ci`, `npm test`, `npm run build`, `npm run preview`. Publish `dist/` at the root of an HTTPS origin. The first online install caches the shelf and Car Jam without fetching the binary puzzle database. Use the offline download in Car Jam to save that pack. Native builds include it. Offline availability does not save every match. `node portable.mjs` after building produces an optional single-file shelf demo, not the installable build; it links out for Car Jam.

Every game title links to its own page (for example `/snakes-and-ladders/` and `/high-five/`). A plain game URL opens a new solo or local game; use the shelf to resume a save or choose a remote mode. Search also matches “Yahtzee” for High Five, a six-category variant. Print opens a paper board, worksheet or scorecard, never a private hand or turn link. Car Jam uses its own deck setup. See [deployment and self-hosted PR checks](deploy/README.md).

| Game | Solo | Pass & play | Encrypted links | Live nearby |
| --- | --- | --- | --- | --- |
| Car Jam, Green Light, Echo Fleet, Mine Trail, Word Compass, Dial Lock, Twelve, Orbit Lines | Yes | — | — | — |
| Veil Run | — | 2 | — | — |
| Triplet, Tide Vault, Pebble Banks, Edge Market | — | 2 | 2 | 2 |
| Snakes & Ladders, High Five | — | 2–4 | 2–4 | 2 |

Car Jam includes a slide puzzle, generator, share codes, QR cards and a print studio at `/carjam/?mode=print`. Old `/carjam.html` links still work. Solo challenges have shareable links; scores are self-reported. High Five is an original six-category dice game. The 36-space race ends after 512 rolls if nobody finishes; highest position wins.

Orbit Lines has four star paths with shareable results. Veil Run is a six-leg hidden-route duel: pass the phone before the other player sets traps. Neither game saves unfinished boards.

Search, category, player count and stars stay in this browser. Clear filters to see all games. The shelf tracks local finishes and the best Green Light move count. Resume one unfinished local game each for Green Light, Echo Fleet, Mine Trail, Word Compass, Dial Lock, Twelve, Triplet, Snakes & Ladders, High Five, Pebble Banks and Edge Market. A new move replaces the previous slot. No cloud recovery: clearing site data removes local progress. Private and network games are excluded from resume.

See [self-hosted publishing](deploy/README.md) to release merged changes without running a public CI worker.

## Finding a game

Use the play-type buttons with search, favorites, category and player count. Live is always two players. The daily alternates Echo Fleet and Twelve at midnight UTC. Only finishing today's puzzle counts toward the device streak; replaying a dated link does not overwrite a regular save. Dates and scores use the device clock, not a competitive service.

For a new deterministic two-player board or drafting game, register a short lowercase ID in `src/engine/play.ts` with its starting board, legal option labels (empty = unavailable) and move function. `play` replays at most 32 actions encoded as digits 0–6; no legal actions ends play and higher total wins. The default table provides local saves, encrypted turns and nearby play. Keep existing IDs and option meanings stable for shared links. Add an illustration, legal and illegal replay tests and a full browser match. Games with private state need a separate protocol, not this public move log.

## Playing with friends

- **By message:** send the key once via a separate trusted channel. Send each new link to the next player in seat order. Everyone needs the same key. Send the last link to everyone. No accounts, key recovery, or background delivery.
- **Live nearby:** both players open the same game on the same network. Send an invite link through trusted chat. The recipient opens it or uses Join a game, confirms and sends back the answer. If disconnected, the host can re-invite from the last recorded public move while the tab stays open. The invitation includes that history. Unbanked rolls are lost and Tide Vault needs a fresh match. Keep both pages open. Manual WebRTC signaling can expose network addresses; there is no STUN, TURN or reconnect. Some networks block direct connections.
- **Tide Vault:** spend six pearls over three hidden bidding rounds. Both players lock bids before opening. Pass the phone face down between players. For message play each player must return to the same browser profile and origin; clearing storage loses the private bid. Send a link after each lock and reveal. Use a browser from start to finish for link games; native deep links are not configured.

## Trust boundary

Use trusted devices and a trusted site. Message links carry a random IV and AES-256-GCM encrypted history in the fragment. The shared key is separate. `#t1.` is Triplet; `#g1.` carries the race or dice game, optional player count and moves. `#d1.` carries Tide Vault commitments and reveals. Pending mail bids and a per-match receipt are kept in that browser's local storage, accessible to anyone with access to the profile or page scripts. Other players see a salted SHA-256 commitment until reveal. This is friendly play, not protection against abandonment, dishonest rolls, forged messages by key holders or conflicting histories. Never use for stakes.

## Browser checks

With the production preview running at `127.0.0.1:4173` and Chromium installed:

```sh
npm install --no-save --ignore-scripts playwright-core@1.66.1
export CHROME="$(command -v chromium)" CHROMIUM="$(command -v chromium)"
export CARJAM_ORIGIN=http://127.0.0.1:4173
for test in smoke.cjs tables-smoke.cjs duel-smoke.cjs carjam-smoke.cjs offline-smoke.cjs; do node "$test" || exit 1; done
```

Isolated browser contexts are not separate devices. Physical QR scanning, printing, WebRTC across networks and native installs require separate device tests.

## License

Open Game Shelf, including Asher Westerveld's [integrated Car Jam work](NOTICE-CarJam.txt), is free software. You may redistribute and modify it under the [GNU General Public License](LICENSE) as published by the Free Software Foundation, either version 3 or (at your option) any later version (`GPL-3.0-or-later`). It comes without warranty, including implied warranties of merchantability or fitness for a particular purpose. Third-party components retain their respective licenses.
