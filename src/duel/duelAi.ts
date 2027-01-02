export type DuelAiState = {
  coins: readonly number[];
  scores: readonly number[];
  rounds: readonly { a: number; b: number; pot: number }[];
  pot: number;
  player: number;
};

export function pickDuelBid(state: DuelAiState): number {
  const seat = state.player;
  const opp = seat === 0 ? 1 : 0;
  const myCoins = state.coins[seat];
  const oppCoins = state.coins[opp];
  const maxBid = Math.min(4, myCoins);
  if (maxBid <= 0) return 0;

  const tide = state.rounds.length; // 0, 1, 2
  const myScore = state.scores[seat];
  const oppScore = state.scores[opp];

  // If I'm already guaranteed to win regardless of remaining pots, save or bid 0.
  const remainingFuturePot =
    tide === 0 ? state.pot + 5 : tide === 1 ? state.pot + 2 : state.pot;
  if (myScore > oppScore + remainingFuturePot) {
    return 0;
  }

  // Final tide: bid enough to outbid opponent's max possible bid if needed, else all-in up to 4.
  if (tide >= 2) {
    if (myScore + state.pot < oppScore) {
      // Cannot catch up even by winning final tide; bid 0.
      return 0;
    }
    const oppCap = Math.min(4, oppCoins);
    if (myCoins > oppCap) return Math.min(maxBid, oppCap + 1);
    return maxBid;
  }

  // If opponent has 0 coins, bidding 1 wins the tide cheaply.
  if (oppCoins === 0) return 1;

  const oppCap = Math.min(4, oppCoins);
  if (tide === 0) {
    // Tide 1 (2 stars): save pearls for Tide 2 (3 stars) unless we can contest cheaply.
    const candidates = [0, 1, 2, 3].filter((b) => b <= maxBid);
    // Favor 2 when coins are plentiful, 1 or 2 to avoid burning 4 early.
    if (myCoins >= 6) {
      const choice = Math.min(maxBid, 2);
      return candidates.includes(choice) ? choice : candidates[candidates.length - 1];
    }
    return Math.min(maxBid, 1);
  }

  // Tide 2 (3 stars + potential carry-over pot): prioritize winning if behind or pot >= 4.
  const highPot = state.pot >= 4 || oppScore > myScore;
  if (highPot) {
    // Keep at least 1 pearl for Tide 3 if possible, unless winning now seals the match.
    if (myScore + state.pot > oppScore + 2 && myCoins > oppCap) {
      return Math.min(maxBid, oppCap + 1);
    }
    return Math.min(maxBid, Math.max(2, Math.min(maxBid, myCoins - 1)));
  }

  return Math.min(maxBid, Math.max(1, Math.floor(myCoins / 2)));
}
