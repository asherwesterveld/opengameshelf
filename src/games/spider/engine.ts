export type SuitCount = 1 | 2 | 4;

export type Suit = "spades" | "hearts" | "clubs" | "diamonds";

export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;

export interface SpiderCard {
  suit: Suit;
  rank: Rank;
  faceUp: boolean;
}

export interface SpiderState {
  seed: number;
  suits: SuitCount;
  tableau: SpiderCard[][];
  stock: SpiderCard[][];
  completedRuns: Suit[];
  moves: number;
  won: boolean;
}

export type SerializedSpiderState = {
  seed: number;
  suits: SuitCount;
  tableau: string[][];
  stock: string[][];
  completedRuns: Suit[];
  moves: number;
};

export type SpiderSave = {
  seed: number;
  suits: SuitCount;
  state: SerializedSpiderState;
  moves: number;
};

export type SpiderHint =
  | {
      type: "move";
      fromCol: number;
      fromIndex: number;
      toCol: number;
      description: string;
    }
  | {
      type: "deal";
      description: string;
    };

export type DealStockResult =
  | { ok: true; next: SpiderState; completedSuits: Suit[] }
  | { ok: false; reason: string };

export type MoveResult =
  | { ok: true; next: SpiderState; completedSuit: Suit | null }
  | { ok: false; reason: string };

const ALL_SUITS: readonly Suit[] = ["spades", "hearts", "clubs", "diamonds"];

const SUIT_CHAR: Record<Suit, string> = {
  spades: "S",
  hearts: "H",
  clubs: "C",
  diamonds: "D",
};

const CHAR_SUIT: Record<string, Suit> = {
  S: "spades",
  H: "hearts",
  C: "clubs",
  D: "diamonds",
};

export function formatRank(rank: Rank): string {
  switch (rank) {
    case 1:
      return "A";
    case 11:
      return "J";
    case 12:
      return "Q";
    case 13:
      return "K";
    default:
      return String(rank);
  }
}

export function suitSymbol(suit: Suit): string {
  switch (suit) {
    case "spades":
      return "♠";
    case "hearts":
      return "♥";
    case "clubs":
      return "♣";
    case "diamonds":
      return "♦";
  }
}

export function isRedSuit(suit: Suit): boolean {
  return suit === "hearts" || suit === "diamonds";
}

export function normalizeSpiderSeed(seed: number): number {
  const n = Math.floor(Number.isFinite(seed) ? seed : 1);
  if (n < 1) return 1;
  if (n > 256) return ((n - 1) % 256) + 1;
  return n;
}

function createRng(seed: number): () => number {
  let state = (seed | 0) ^ 0x9e3779b9;
  if (state === 0) state = 0x6d2b79f5;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildSpiderDeck(suits: SuitCount): SpiderCard[] {
  const activeSuits: Suit[] = ALL_SUITS.slice(0, suits);
  const copiesPerSuit = 8 / suits;
  const deck: SpiderCard[] = [];
  for (const suit of activeSuits) {
    for (let copy = 0; copy < copiesPerSuit; copy++) {
      for (let r = 1; r <= 13; r++) {
        deck.push({ suit, rank: r as Rank, faceUp: false });
      }
    }
  }
  return deck;
}

export function dealSpider(seed: number, suits: SuitCount = 1): SpiderState {
  const s = normalizeSpiderSeed(seed);
  const rng = createRng((s * 1640531513) ^ (suits * 2654435761));
  const deck = buildSpiderDeck(suits);

  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }

  const tableau: SpiderCard[][] = Array.from({ length: 10 }, () => []);
  let cursor = 0;
  // First 4 columns receive 6 cards; remaining 6 columns receive 5 cards (54 total)
  for (let col = 0; col < 10; col++) {
    const count = col < 4 ? 6 : 5;
    for (let i = 0; i < count; i++) {
      const card = { ...deck[cursor++], faceUp: i === count - 1 };
      tableau[col].push(card);
    }
  }

  // Remaining 50 cards become 5 stock piles of 10 cards each
  const stock: SpiderCard[][] = [];
  for (let deal = 0; deal < 5; deal++) {
    const pile: SpiderCard[] = [];
    for (let i = 0; i < 10; i++) {
      pile.push({ ...deck[cursor++], faceUp: false });
    }
    stock.push(pile);
  }

  return {
    seed: s,
    suits,
    tableau,
    stock,
    completedRuns: [],
    moves: 0,
    won: false,
  };
}

export function cloneSpiderState(state: SpiderState): SpiderState {
  return {
    seed: state.seed,
    suits: state.suits,
    tableau: state.tableau.map((col) => col.map((c) => ({ ...c }))),
    stock: state.stock.map((pile) => pile.map((c) => ({ ...c }))),
    completedRuns: [...state.completedRuns],
    moves: state.moves,
    won: state.won,
  };
}

export function isMovableRun(
  col: readonly SpiderCard[],
  fromIndex: number,
): boolean {
  if (fromIndex < 0 || fromIndex >= col.length) return false;
  if (!col[fromIndex].faceUp) return false;
  for (let i = fromIndex; i < col.length - 1; i++) {
    const upper = col[i];
    const lower = col[i + 1];
    if (!lower.faceUp) return false;
    if (lower.suit !== upper.suit) return false;
    if (lower.rank !== upper.rank - 1) return false;
  }
  return true;
}

export function canMoveRun(
  state: SpiderState,
  fromCol: number,
  fromIndex: number,
  toCol: number,
): boolean {
  if (state.won) return false;
  if (fromCol === toCol) return false;
  if (fromCol < 0 || fromCol >= 10 || toCol < 0 || toCol >= 10) return false;
  const src = state.tableau[fromCol];
  if (!isMovableRun(src, fromIndex)) return false;
  const dst = state.tableau[toCol];
  if (dst.length === 0) return true;
  const dstTop = dst[dst.length - 1];
  const movingHead = src[fromIndex];
  return dstTop.faceUp && dstTop.rank === movingHead.rank + 1;
}

function extractCompletedRun(col: SpiderCard[]): Suit | null {
  if (col.length < 13) return null;
  const start = col.length - 13;
  const suit = col[start].suit;
  for (let offset = 0; offset < 13; offset++) {
    const card = col[start + offset];
    if (!card.faceUp || card.suit !== suit || card.rank !== 13 - offset) {
      return null;
    }
  }
  col.splice(start, 13);
  if (col.length > 0 && !col[col.length - 1].faceUp) {
    col[col.length - 1] = { ...col[col.length - 1], faceUp: true };
  }
  return suit;
}

export function moveRun(
  state: SpiderState,
  fromCol: number,
  fromIndex: number,
  toCol: number,
): MoveResult {
  if (!canMoveRun(state, fromCol, fromIndex, toCol)) {
    return { ok: false, reason: "Illegal move." };
  }
  const next = cloneSpiderState(state);
  const src = next.tableau[fromCol];
  const dst = next.tableau[toCol];
  const moving = src.splice(fromIndex);
  dst.push(...moving);

  if (src.length > 0 && !src[src.length - 1].faceUp) {
    src[src.length - 1] = { ...src[src.length - 1], faceUp: true };
  }

  const completedSuit = extractCompletedRun(dst);
  if (completedSuit) {
    next.completedRuns.push(completedSuit);
  }

  next.moves += 1;
  next.won = next.completedRuns.length === 8;
  return { ok: true, next, completedSuit };
}

export function canDealStock(
  state: SpiderState,
): { ok: true } | { ok: false; reason: string } {
  if (state.won) {
    return { ok: false, reason: "Puzzle already won." };
  }
  if (state.stock.length === 0) {
    return { ok: false, reason: "No stock piles left to deal." };
  }
  if (state.tableau.some((col) => col.length === 0)) {
    return {
      ok: false,
      reason: "Fill every empty column before dealing from stock.",
    };
  }
  return { ok: true };
}

export function dealStock(state: SpiderState): DealStockResult {
  const check = canDealStock(state);
  if (!check.ok) return check;

  const next = cloneSpiderState(state);
  const pile = next.stock.pop()!;
  const completedSuits: Suit[] = [];

  for (let col = 0; col < 10; col++) {
    const card = { ...pile[col], faceUp: true };
    next.tableau[col].push(card);
    const done = extractCompletedRun(next.tableau[col]);
    if (done) {
      next.completedRuns.push(done);
      completedSuits.push(done);
    }
  }

  next.moves += 1;
  next.won = next.completedRuns.length === 8;
  return { ok: true, next, completedSuits };
}

function wouldCompleteRunAfterMove(
  col: readonly SpiderCard[],
  moving: readonly SpiderCard[],
): boolean {
  const combined = [...col, ...moving];
  if (combined.length < 13) return false;
  const start = combined.length - 13;
  const suit = combined[start].suit;
  for (let offset = 0; offset < 13; offset++) {
    const c = combined[start + offset];
    if (!c.faceUp || c.suit !== suit || c.rank !== 13 - offset) return false;
  }
  return true;
}

export function findHint(state: SpiderState): SpiderHint | null {
  if (state.won) return null;

  let best: { score: number; hint: SpiderHint } | null = null;

  for (let fromCol = 0; fromCol < 10; fromCol++) {
    const src = state.tableau[fromCol];
    for (let fromIndex = 0; fromIndex < src.length; fromIndex++) {
      if (!isMovableRun(src, fromIndex)) continue;
      const head = src[fromIndex];
      const uncoversFaceDown = fromIndex > 0 && !src[fromIndex - 1].faceUp;
      const freesColumn = fromIndex === 0;
      const alreadySameSuitParent =
        fromIndex > 0 &&
        src[fromIndex - 1].faceUp &&
        src[fromIndex - 1].suit === head.suit &&
        src[fromIndex - 1].rank === head.rank + 1;
      const alreadyAnyParent =
        fromIndex > 0 &&
        src[fromIndex - 1].faceUp &&
        src[fromIndex - 1].rank === head.rank + 1;

      for (let toCol = 0; toCol < 10; toCol++) {
        if (!canMoveRun(state, fromCol, fromIndex, toCol)) continue;
        const dst = state.tableau[toCol];

        // Skip shuffling an entire base run from one column directly to an empty column
        if (freesColumn && dst.length === 0) continue;
        // Skip breaking a same-suit run onto another column unless it completes a K..A run
        const completes = wouldCompleteRunAfterMove(dst, src.slice(fromIndex));
        if (alreadySameSuitParent && !completes) continue;

        let score = 0;
        if (completes) {
          score += 1000;
        }
        if (dst.length > 0) {
          const dstTop = dst[dst.length - 1];
          const sameSuitMerge = dstTop.suit === head.suit;
          if (sameSuitMerge) score += 200;
          else if (alreadyAnyParent && !uncoversFaceDown && !freesColumn) {
            // Moving an off-suit stack onto another off-suit stack of identical rank achieves nothing
            continue;
          } else {
            score += 30;
          }
          if (uncoversFaceDown) score += 120;
          if (freesColumn) score += 90;
          // Prefer moving longer runs
          score += (src.length - fromIndex) * 2;
        } else {
          // Moving onto an empty column
          if (uncoversFaceDown) score += 80;
          else if (alreadyAnyParent) score += 25;
          else continue;
        }

        const label = `${formatRank(head.rank)}${suitSymbol(head.suit)}`;
        const description =
          dst.length === 0
            ? `Move ${label} from column ${fromCol + 1} to empty column ${toCol + 1}.`
            : `Move ${label} from column ${fromCol + 1} onto ${formatRank(
                dst[dst.length - 1].rank,
              )}${suitSymbol(dst[dst.length - 1].suit)} in column ${toCol + 1}.`;

        if (!best || score > best.score) {
          best = {
            score,
            hint: {
              type: "move",
              fromCol,
              fromIndex,
              toCol,
              description,
            },
          };
        }
      }
    }
  }

  if (best) return best.hint;

  if (canDealStock(state).ok) {
    return {
      type: "deal",
      description: "Deal 10 new cards from the stock.",
    };
  }

  return null;
}

function encodeCard(card: SpiderCard): string {
  return `${SUIT_CHAR[card.suit]}${card.rank}${card.faceUp ? "u" : "d"}`;
}

function decodeCard(raw: unknown): SpiderCard | null {
  if (typeof raw !== "string") return null;
  const m = /^([SHCD])(1[0-3]|[1-9])([ud])$/.exec(raw);
  if (!m) return null;
  const suit = CHAR_SUIT[m[1]];
  const rank = Number(m[2]) as Rank;
  const faceUp = m[3] === "u";
  return { suit, rank, faceUp };
}

export function serializeSpider(state: SpiderState): SerializedSpiderState {
  return {
    seed: state.seed,
    suits: state.suits,
    tableau: state.tableau.map((col) => col.map(encodeCard)),
    stock: state.stock.map((pile) => pile.map(encodeCard)),
    completedRuns: [...state.completedRuns],
    moves: state.moves,
  };
}

export function deserializeSpider(raw: unknown): SpiderState | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const keys = Object.keys(obj).sort().join(" ");
  if (keys !== "completedRuns moves seed stock suits tableau") return null;

  const { seed, suits, tableau, stock, completedRuns, moves } = obj;
  if (typeof seed !== "number" || !Number.isInteger(seed) || seed < 1 || seed > 256) {
    return null;
  }
  if (suits !== 1 && suits !== 2 && suits !== 4) return null;
  if (
    typeof moves !== "number" ||
    !Number.isInteger(moves) ||
    moves < 0 ||
    moves > 1e8
  ) {
    return null;
  }
  if (!Array.isArray(tableau) || tableau.length !== 10) return null;
  if (!Array.isArray(stock) || stock.length > 5) return null;
  if (!Array.isArray(completedRuns) || completedRuns.length > 8) return null;

  const allowedSuits = new Set<Suit>(ALL_SUITS.slice(0, suits));
  const counts = new Map<string, number>();
  const recordCard = (suit: Suit, rank: Rank): boolean => {
    if (!allowedSuits.has(suit)) return false;
    const key = `${suit}:${rank}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return true;
  };

  const parsedTableau: SpiderCard[][] = [];
  for (const colRaw of tableau) {
    if (!Array.isArray(colRaw) || colRaw.length > 104) return null;
    const col: SpiderCard[] = [];
    let seenFaceUp = false;
    for (const item of colRaw) {
      const card = decodeCard(item);
      if (!card || !recordCard(card.suit, card.rank)) return null;
      // Face-down cards must precede face-up cards
      if (seenFaceUp && !card.faceUp) return null;
      if (card.faceUp) seenFaceUp = true;
      col.push(card);
    }
    if (col.length > 0 && !col[col.length - 1].faceUp) return null;
    parsedTableau.push(col);
  }

  const parsedStock: SpiderCard[][] = [];
  for (const pileRaw of stock) {
    if (!Array.isArray(pileRaw) || pileRaw.length !== 10) return null;
    const pile: SpiderCard[] = [];
    for (const item of pileRaw) {
      const card = decodeCard(item);
      if (!card || card.faceUp || !recordCard(card.suit, card.rank)) return null;
      pile.push(card);
    }
    parsedStock.push(pile);
  }

  const parsedRuns: Suit[] = [];
  for (const s of completedRuns) {
    if (typeof s !== "string" || !allowedSuits.has(s as Suit)) return null;
    const suit = s as Suit;
    parsedRuns.push(suit);
    for (let r = 1; r <= 13; r++) {
      if (!recordCard(suit, r as Rank)) return null;
    }
  }

  // Verify exact 104-card multiset invariant for the suit count
  const expectedCopies = 8 / suits;
  let totalCards = 0;
  for (const suit of allowedSuits) {
    for (let r = 1; r <= 13; r++) {
      const c = counts.get(`${suit}:${r}`) ?? 0;
      if (c !== expectedCopies) return null;
      totalCards += c;
    }
  }
  if (totalCards !== 104) return null;

  return {
    seed,
    suits,
    tableau: parsedTableau,
    stock: parsedStock,
    completedRuns: parsedRuns,
    moves,
    won: parsedRuns.length === 8,
  };
}
