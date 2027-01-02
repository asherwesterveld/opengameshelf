export const PALETTES = [
  "olive",
  "teal",
  "rust",
  "gold",
  "plum",
  "slate",
  "crimson",
  "lavender",
] as const;

export type PaletteId = (typeof PALETTES)[number];

export type LaunchMode = "solo" | "local" | "mail" | "live" | "ble";

export type GameRegistryEntry = {
  id: string;
  slug: string;
  artKey: string;
  action: string;
  title: string;
  category: string;
  playersLabel: string;
  seats: readonly number[];
  hasSeats: boolean;
  palette: PaletteId;
  desc: string;
  rulesText: string;
  printable: boolean;
  resumable: boolean;
  aliases: string;
  launchModes: readonly LaunchMode[];
};

// Balanced 8-palette assignment (2 games per palette):
// Olive: Green Light, Pebble Banks | Teal: Echo Fleet, Tide Vault
// Rust: Triplet, Mine Trail        | Gold: High Five, Snakes & Ladders
// Plum: Twelve, Edge Market        | Slate: Dial Lock, Salvo Fleet
// Crimson: Car Jam, Word Compass   | Lavender: Orbit Lines, Veil Run
export const GAME_REGISTRY: readonly GameRegistryEntry[] = [
  {
    id: "dice",
    slug: "high-five",
    artKey: "dice",
    action: "dice",
    title: "High Five",
    category: "Dice",
    playersLabel: "2–4P",
    seats: [2, 3, 4],
    hasSeats: true,
    palette: "gold",
    desc: "Roll up to three times. Hold dice and bank one of 13 rows each turn. Classic (13) scorecard.",
    rulesText:
      "Roll five dice up to three times, holding any between rolls. Bank one of 13 rows each turn. Score 63+ in Upper for a +35 bonus. Highest total wins.",
    printable: true,
    resumable: true,
    aliases: "yahtzee dice scorecard",
    launchModes: ["local", "mail", "live"],
  },
  {
    id: "car",
    slug: "carjam",
    artKey: "car-jam",
    action: "a",
    title: "Car Jam",
    category: "Puzzle",
    playersLabel: "Solo",
    seats: [1],
    hasSeats: false,
    palette: "crimson",
    desc: "Slide vehicles on a 6×6 grid to free the target car. Includes QR cards & print studio.",
    rulesText:
      "Slide horizontal and vertical vehicles along their lanes to clear a path for the red car to exit on the right.",
    printable: true,
    resumable: false,
    aliases: "rush hour traffic puzzle",
    launchModes: ["solo"],
  },
  {
    id: "draft",
    slug: "twelve",
    artKey: "draft",
    action: "draft",
    title: "Twelve",
    category: "Numbers",
    playersLabel: "Solo",
    seats: [1],
    hasSeats: false,
    palette: "plum",
    desc: "Pick three cards per hand. Hit exactly 12 for 10 points without busting.",
    rulesText:
      "Pick three cards per hand across five hands. Exactly 12 earns 10 points. Below 12 scores one point per pip above 5. Go over 12 and score zero.",
    printable: true,
    resumable: true,
    aliases: "daily sum cards",
    launchModes: ["solo"],
  },
  {
    id: "sonar",
    slug: "echo-fleet",
    artKey: "sonar",
    action: "sonar",
    title: "Echo Fleet",
    category: "Logic",
    playersLabel: "Solo",
    seats: [1],
    hasSeats: false,
    palette: "teal",
    desc: "Find three hidden vessels using row and column sonar echoes.",
    rulesText:
      "Find three hidden vessels on the 5×5 grid. Each miss reveals the total number of ships in its row and column, including hits.",
    printable: true,
    resumable: true,
    aliases: "daily battleship sonar",
    launchModes: ["solo"],
  },
  {
    id: "triplet",
    slug: "triplet",
    artKey: "triplet",
    action: "local",
    title: "Triplet",
    category: "Strategy",
    playersLabel: "2P",
    seats: [2],
    hasSeats: false,
    palette: "rust",
    desc: "Claim three in a row on a 4×4 board. Diagonals count.",
    rulesText:
      "Take turns marking an open square on the 4×4 grid. First player to claim three in a row, column, or diagonal wins.",
    printable: true,
    resumable: true,
    aliases: "tic tac toe three",
    launchModes: ["local", "mail", "live"],
  },
  {
    id: "race",
    slug: "snakes-and-ladders",
    artKey: "race",
    action: "race",
    title: "Snakes & Ladders",
    category: "Classic",
    playersLabel: "2–4P",
    seats: [2, 3, 4],
    hasSeats: true,
    palette: "gold",
    desc: "36-space race across ladders and snakes with bounce-back overshoots.",
    rulesText:
      "Roll to race to space 36. Climb green ladders, slide down red snakes, and bounce back from 36 on overshoots.",
    printable: true,
    resumable: true,
    aliases: "chutes race board",
    launchModes: ["local", "mail", "live"],
  },
  {
    id: "duel",
    slug: "tide-vault",
    artKey: "tide-vault",
    action: "duel",
    title: "Tide Vault",
    category: "Bluffing",
    playersLabel: "2P",
    seats: [2],
    hasSeats: false,
    palette: "teal",
    desc: "Spend six pearls over three hidden bidding rounds. Both lock before revealing.",
    rulesText:
      "Six pearls each. Secretly bid 0–4 per tide. Both pay; high bid takes the stars (2, 3, 2). Ties carry forward except on the final tide.",
    printable: true,
    resumable: false,
    aliases: "pearls bid auction",
    launchModes: ["local", "mail", "live"],
  },
  {
    id: "salvo",
    slug: "salvo-fleet",
    artKey: "salvo",
    action: "salvo",
    title: "Salvo Fleet",
    category: "Strategy",
    playersLabel: "2P",
    seats: [2],
    hasSeats: false,
    palette: "slate",
    desc: "Hide your 6×6 fleet and trade encrypted salvos by message or pass & play.",
    rulesText:
      "Hide 3 ships (sizes 3, 2, 2) on your 6×6 grid. Each turn fire 1 shot per surviving ship until an entire fleet is sunk.",
    printable: false,
    resumable: false,
    aliases: "naval battleship salvo",
    launchModes: ["local", "mail", "live"],
  },
  {
    id: "pebbles",
    slug: "pebble-banks",
    artKey: "pebbles",
    action: "pebbles",
    title: "Pebble Banks",
    category: "Strategy",
    playersLabel: "2P",
    seats: [2],
    hasSeats: false,
    palette: "olive",
    desc: "Take stones from one bank each turn. Take the last stone to win.",
    rulesText:
      "Take any number of stones from a single bank on your turn. The player who takes the last stone wins.",
    printable: true,
    resumable: true,
    aliases: "nim mancala stones",
    launchModes: ["local", "mail", "live"],
  },
  {
    id: "edges",
    slug: "edge-market",
    artKey: "edges",
    action: "edges",
    title: "Edge Market",
    category: "Drafting",
    playersLabel: "2P",
    seats: [2],
    hasSeats: false,
    palette: "plum",
    desc: "Claim a card from either end of the row. Highest total wins.",
    rulesText:
      "Take turns claiming a card from either the left or right end of the row. Highest total after eight picks wins.",
    printable: true,
    resumable: true,
    aliases: "cards trade draft",
    launchModes: ["local", "mail", "live"],
  },
  {
    id: "solo",
    slug: "green-light",
    artKey: "green-light",
    action: "solo",
    title: "Green Light",
    category: "Puzzle",
    playersLabel: "Solo",
    seats: [1],
    hasSeats: false,
    palette: "olive",
    desc: "Turn every light green in as few moves as possible across 6 junctions.",
    rulesText:
      "Turn every light green. Tapping a tile flips it and its orthogonal neighbors (up, down, left, right).",
    printable: true,
    resumable: true,
    aliases: "lights out switches",
    launchModes: ["solo"],
  },
  {
    id: "trail",
    slug: "mine-trail",
    artKey: "trail",
    action: "trail",
    title: "Mine Trail",
    category: "Logic",
    playersLabel: "Solo",
    seats: [1],
    hasSeats: false,
    palette: "rust",
    desc: "Cross from the top row to the bottom while dodging hidden mines.",
    rulesText:
      "Cross from the top row to the bottom row stepping to any adjacent tile, including diagonals. Numbers count nearby mines.",
    printable: true,
    resumable: true,
    aliases: "minesweeper sweep",
    launchModes: ["solo"],
  },
  {
    id: "words",
    slug: "word-compass",
    artKey: "words",
    action: "words",
    title: "Word Compass",
    category: "Word",
    playersLabel: "Solo",
    seats: [1],
    hasSeats: false,
    palette: "crimson",
    desc: "Find the 4-letter word in eight guesses with directional alphabet hints.",
    rulesText:
      "Find the hidden four-letter word in eight guesses. ✓ is exact, ↑ means later in the alphabet, ↓ means earlier.",
    printable: true,
    resumable: true,
    aliases: "letters spelling wordle",
    launchModes: ["solo"],
  },
  {
    id: "digits",
    slug: "dial-lock",
    artKey: "digits",
    action: "digits",
    title: "Dial Lock",
    category: "Logic",
    playersLabel: "Solo",
    seats: [1],
    hasSeats: false,
    palette: "slate",
    desc: "Crack four digits in six guesses with higher/lower feedback.",
    rulesText:
      "Crack the four-digit code in six guesses. Repeats allowed. ✓ is exact, ↑ means higher, ↓ means lower.",
    printable: true,
    resumable: true,
    aliases: "mastermind code safe",
    launchModes: ["solo"],
  },
  {
    id: "orbit",
    slug: "orbit-lines",
    artKey: "orbit",
    action: "orbit",
    title: "Orbit Lines",
    category: "Puzzle",
    playersLabel: "Solo",
    seats: [1],
    hasSeats: false,
    palette: "lavender",
    desc: "Connect constellation paths across four challenges with shareable results.",
    rulesText:
      "Pick one light per column. Links can stay in the same row or move one row up or down. Match all row totals and the moon total.",
    printable: true,
    resumable: false,
    aliases: "stars space",
    launchModes: ["solo"],
  },
  {
    id: "veil",
    slug: "veil-run",
    artKey: "veil",
    action: "veil",
    title: "Veil Run",
    category: "Strategy",
    playersLabel: "2P",
    seats: [2],
    hasSeats: false,
    palette: "lavender",
    desc: "Six-leg hidden-route duel. Pass the phone before setting traps.",
    rulesText:
      "Play six legs, swapping Runner and Watcher. The Runner secretly crosses four gates and lights one signal gate; the Watcher traps two unlit gates. Escaping scores 2, a hit scores 1.",
    printable: true,
    resumable: false,
    aliases: "traps hidden route",
    launchModes: ["local"],
  },
];

export const GAME_MAP: Readonly<Record<string, GameRegistryEntry>> =
  Object.fromEntries(GAME_REGISTRY.map((g) => [g.id, g]));

export function getGame(id: string): GameRegistryEntry | undefined {
  return Object.hasOwn(GAME_MAP, id) ? GAME_MAP[id] : undefined;
}

export const RESUMABLE_GAME_IDS: readonly string[] = GAME_REGISTRY.filter(
  (g) => g.resumable,
).map((g) => g.id);

export const GAME_PATHS: Record<string, string> = Object.fromEntries(
  GAME_REGISTRY.map((g) => [g.id, g.slug]),
);
