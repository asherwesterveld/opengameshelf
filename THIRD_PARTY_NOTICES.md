# Third-Party Notices and Licensing

## Project License

Open Game Shelf is licensed under the **GNU General Public License v3.0 or later** (`GPL-3.0-or-later`). See [`LICENSE`](LICENSE) for the full license text.

---

## Incorporated Works & Assets

### Car Jam (`src/carjam/`)
- **Author**: Asher Westerveld
- **Notice**: [`NOTICE-CarJam.txt`](NOTICE-CarJam.txt)
- **License**: Originally published under the MIT License; incorporated into Open Game Shelf under `GPL-3.0-or-later` by permission of the author (earlier MIT grants remain unrevoked).
- **Puzzle & Mathematical Credits**:
  - **Nob Yoshigahara** — inventor of the 6×6 sliding-block traffic puzzle.
  - **Michael Fogleman** — exhaustive 6×6 sliding-block analysis and discovery of the 51-move configuration used as a mutation seed for Grand Master puzzles.

### Fraunces Font (`public/fonts/fraunces-latin.woff2`)
- **Copyright**: The Fraunces Project Authors (`https://github.com/undercasetype/Fraunces`)
- **License**: **SIL Open Font License 1.1** (`OFL-1.1`)
- Self-hosted locally with zero external font CDN requests.

---

## Runtime Dependencies (`package.json`)

| Package | Version | License | Purpose |
| :--- | :--- | :--- | :--- |
| `react` | `19.3.1` (`^19.0.0`) | `MIT` | UI component runtime |
| `react-dom` | `19.3.1` (`^19.0.0`) | `MIT` | DOM renderer for React components |
| `trystero` | `0.27.1` (`^0.27.1`) | `MIT` | Serverless WebRTC signaling & Live P2P transport |
| `qrcode` | `1.5.4` (`^1.5.4`) | `MIT` | Client-side SVG/Canvas QR code generation |
| `jsqr` | `1.4.0` (`^1.4.0`) | `Apache-2.0` | Client-side camera QR code decoding |
| `@capacitor/core` | `8.7.2` | `MIT` | Native iOS & Android WebView bridge |
| `@capacitor/android` | `8.7.2` | `MIT` | Android native shell runtime |
| `@capacitor/ios` | `8.7.2` | `MIT` | iOS native shell runtime |
| `@capgo/capacitor-bluetooth-low-energy` | `8.2.12` | `MPL-2.0` | Native Bluetooth Low Energy transport for nearby multiplayer |
