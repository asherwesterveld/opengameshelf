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
export function match(kind: "race" | "dice", log: string, seats = 2) {
  if (!Number.isInteger(seats) || seats < 2 || seats > 4)
    throw Error("Invalid player count");
  const size = kind === "race" ? 1 : 6;
  if (
    typeof log !== "string" ||
    log.length % size ||
    log.length > 512 ||
    /[^0-6]/.test(log)
  )
    throw Error();
  const totals: number[] = Array(seats).fill(0),
    cards: Record<number, number>[] = Array.from({ length: seats }, () => ({}));
  let done = false,
    turn = 0;
  for (let i = 0; i < log.length; i += size) {
    if (done) throw Error();
    const n = +log[i],
      p = turn++ % seats;
    if (kind === "race") {
      totals[p] = move(totals[p], n);
      done = totals[p] === 36 || turn === 512;
    } else {
      if (n >= 6 || n in cards[p]) throw Error();
      totals[p] += cards[p][n] = points(
        [...log.slice(i + 1, i + 6)].map(Number),
      )[n];
      done = turn === seats * 6;
    }
  }
  return { totals, cards, turn, done };
}
