const valid = (i: number) => Number.isInteger(i) && i >= 0 && i < 25;
export function sonar(ships: number[]) {
  if (ships.length !== 3 || new Set(ships).size !== 3 || !ships.every(valid))
    throw Error();
  const shots = new Map<number, number>(),
    won = () => ships.every((i) => shots.has(i));
  return {
    shots,
    won,
    fire(i: number) {
      if (!valid(i) || shots.has(i) || won()) throw Error();
      const clue = ships.includes(i)
        ? 9
        : ships.filter(
            (j) => i % 5 === j % 5 || Math.floor(i / 5) === Math.floor(j / 5),
          ).length;
      shots.set(i, clue);
      return clue;
    },
  };
}
export function trail(mines: number[]) {
  const near = (a: number, b: number) =>
    Math.max(
      Math.abs((a % 5) - (b % 5)),
      Math.abs(Math.floor(a / 5) - Math.floor(b / 5)),
    ) === 1;
  return {
    path: [] as number[],
    end: "",
    clue: (i: number) =>
      mines.includes(i) ? 9 : mines.filter((j) => near(i, j)).length,
    can(i: number) {
      return (
        !this.end &&
        valid(i) &&
        (this.path.length ? near(i, this.path.at(-1)!) : i < 5)
      );
    },
    step(i: number) {
      if (!this.can(i)) throw Error();
      this.path.push(i);
      if (mines.includes(i)) this.end = "Mine hit";
      else if (i >= 20) this.end = "Across!";
      return this.clue(i);
    },
  };
}
export function hints(answer: string, guess: string) {
  if (answer.length !== guess.length) throw Error();
  return [...answer].map((v, i) =>
    v === guess[i] ? "✓" : v > guess[i] ? "↑" : "↓",
  );
}
export function draft(deck: number[]) {
  return {
    score: 0,
    selected: [] as number[],
    hand: () => deck.slice(0, 4),
    done: () => !deck.length,
    take(i: number) {
      if (
        this.done() ||
        !Number.isInteger(i) ||
        i < 0 ||
        i > 3 ||
        this.selected.includes(i)
      )
        throw Error();
      this.selected.push(i);
      if (this.selected.length === 3) {
        const sum = this.selected.reduce((a, j) => a + deck[j], 0);
        this.score += sum > 12 ? 0 : sum === 12 ? 10 : Math.max(0, sum - 5);
        deck.splice(0, 4);
        this.selected = [];
        return sum;
      }
    },
  };
}
export const jumps: Record<number, number> = {
  3: 14,
  8: 19,
  12: 26,
  17: 5,
  22: 11,
  25: 34,
  31: 18,
  35: 23,
};
export function move(start: number, die: number) {
  if (!Number.isInteger(die) || die < 1 || die > 6) throw Error();
  const n = 36 - Math.abs(36 - start - die);
  return jumps[n] ?? n;
}
export function points(d: number[]) {
  if (d.length !== 5 || d.some((x) => !Number.isInteger(x) || x < 1 || x > 6))
    throw Error();
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0),
    groups = new Set(d).size;
  return [
    sum(d.filter((x) => x % 2 === 0)),
    sum(d.filter((x) => x % 2)),
    d.some((x) => d.filter((y) => y === x).length >= 3) ? sum(d) : 0,
    groups === 5 ? 25 : 0,
    groups === 1 ? 40 : 0,
    sum(d),
  ];
}
export const classicRows = [
  "Ones · sum",
  "Twos · sum",
  "Threes · sum",
  "Fours · sum",
  "Fives · sum",
  "Sixes · sum",
  "Three alike · sum",
  "Four alike · sum",
  "Full house · 25",
  "Small straight · 30",
  "Large straight · 40",
  "Five alike · 50",
  "Chance · sum",
];

export function classicPoints(d: number[]): number[] {
  if (d.length !== 5 || d.some((x) => !Number.isInteger(x) || x < 1 || x > 6))
    throw Error();
  const sum = d.reduce((a, b) => a + b, 0);
  const counts = [0, 0, 0, 0, 0, 0];
  for (const v of d) counts[v - 1]++;
  const freq = Object.values(counts).filter(Boolean).sort((a, b) => b - a);
  const uniq = Array.from(new Set(d)).sort((a, b) => a - b);
  let run = 1;
  let bestRun = 1;
  for (let i = 1; i < uniq.length; i++) {
    run = uniq[i] === uniq[i - 1] + 1 ? run + 1 : 1;
    if (run > bestRun) bestRun = run;
  }
  return [
    counts[0] * 1,
    counts[1] * 2,
    counts[2] * 3,
    counts[3] * 4,
    counts[4] * 5,
    counts[5] * 6,
    freq[0] >= 3 ? sum : 0,
    freq[0] >= 4 ? sum : 0,
    freq[0] === 3 && freq[1] === 2 ? 25 : 0,
    bestRun >= 4 ? 30 : 0,
    bestRun === 5 ? 40 : 0,
    freq[0] === 5 ? 50 : 0,
    sum,
  ];
}

export function match(kind: "race" | "dice", log: string, seats = 2) {
  if (!Number.isInteger(seats) || seats < 2 || seats > 4)
    throw Error("Invalid player count");
  const size = kind === "race" ? 1 : 6;
  if (
    typeof log !== "string" ||
    log.length % size ||
    log.length > 512 ||
    (kind === "race" && /[^1-6]/.test(log))
  )
    throw Error();
  const totals: number[] = Array(seats).fill(0),
    upperTotals: number[] = Array(seats).fill(0),
    cards: Record<number, number>[] = Array.from({ length: seats }, () => ({}));
  let done = false,
    turn = 0;
  for (let i = 0; i < log.length; i += size) {
    if (done) throw Error();
    const p = turn++ % seats;
    if (kind === "race") {
      const n = +log[i];
      totals[p] = move(totals[p], n);
      done = totals[p] === 36 || turn === 512;
    } else {
      const cat = log[i];
      const diceStr = log.slice(i + 1, i + 6);
      if (!/^[0-9a-c]$/.test(cat) || !/^[1-6]{5}$/.test(diceStr)) throw Error();
      const n = parseInt(cat, 36);
      if (n >= classicRows.length || n in cards[p]) throw Error();
      const score = classicPoints([...diceStr].map(Number))[n];
      cards[p][n] = score;
      totals[p] += score;
      if (n < 6) upperTotals[p] += score;
      done = turn === seats * classicRows.length;
    }
  }
  if (kind === "dice") {
    for (let p = 0; p < seats; p++) {
      if (upperTotals[p] >= 63) totals[p] += 35;
    }
  }
  return { totals, cards, upperTotals, turn, done };
}
