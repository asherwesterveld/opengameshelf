# Open Game Shelf

Car Jam foundation: React, TypeScript, Vite, Vitest and a standalone PWA. No account or game backend. Run `npm ci`, `npm test`, `npm run build`, `npm run preview`. Serve `dist/` at an HTTPS origin root. Offline cache is for the built shell, not match recovery. `node portable.mjs` after building produces a single-file demo. Local links point to a file, not a public site.

Triplet, Snakes & Ladders and High Five support two-player pass-and-play and encrypted turns. Only Triplet also supports live connections. Dice rolls are friendly play, not verified. The race ends after 512 rolls if neither reaches 36, highest position wins. `#g1.` uses the same encryption as Triplet with `ogs/table/g1` and a game-prefixed move log. Echo Fleet, Mine Trail, Word Compass, Dial Lock and Twelve offer solo challenges with shareable seeds. New rules are under `src/engine`, React table in `src/App.tsx`, DOM game views and transport in `src/shelf.js`.

 Car Jam is currently an external companion, not vendored.

- Green Light: solve a junction and share the score and challenge link. Scores are self-reported.
- Triplet by message: make a move, save the random game key, send it once via a separate trusted channel, then send the turn link in chat. Open the newest link, enter the same key, play and return the next link. Send the last link too so your friend sees the result. Losing the key loses the game. For local tests on different paths transfer the `#` fragment onto the other copy.
- Triplet live: keep both tabs open. Exchange an invite and answer using trusted chat. Uses a WebRTC data channel without STUN, TURN or a signaling service. Try on one LAN; some browsers and networks prevent direct connections. No reconnect or background delivery.

## Trust boundary

`#t1.` carries base64url of a random 12-byte IV followed by Web Crypto AES-256-GCM ciphertext and tag, with `ogs/triplet/t1` as associated data. Plaintext is a sequence of hexadecimal cell indices. Both transports replay moves locally. The shared key is not part of the URL. The app does not persist it. Trust the page origin and anyone with the key. A participant can fork or replay a game. No player authentication, private boards, or cheat prevention. Do not use for stakes. Hidden-information games need separate design and review.

## Browser smoke test

With the production preview running on 127.0.0.1:4173 and Chromium installed:

```sh
npm install --no-save --ignore-scripts playwright-core@1.66.1
CHROME="$(command -v chromium)" node smoke.cjs
```

Exercises a mobile-width solo solve, wrong key and altered link rejection, an encrypted round trip and a live win across isolated Chromium contexts. This does not verify connectivity between physical devices.

## License

Open Game Shelf is free software. You may redistribute and modify it under the
[GNU General Public License](LICENSE) as published by the Free Software Foundation,
either version 3 or (at your option) any later version (`GPL-3.0-or-later`).
It comes without warranty, including implied warranties of merchantability or
fitness for a particular purpose.

The Car Jam foundation retains its [MIT license and copyright notice](NOTICE-CarJam.txt).
Other third-party components retain their respective licenses.
