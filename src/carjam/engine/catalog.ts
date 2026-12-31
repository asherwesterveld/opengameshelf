import type { Board, DifficultyTier, Move, VehicleId, VehicleLength } from './types';

export const BOARD_SIZE = 6;
export const EXIT_ROW = 2;
export const HERO_ID: VehicleId = 'X';

export const CAR_IDS: readonly VehicleId[] = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K',
] as const;

export const TRUCK_IDS: readonly VehicleId[] = ['O', 'P', 'Q', 'R'] as const;

export const ALL_VEHICLE_IDS: readonly VehicleId[] = [
  HERO_ID,
  ...CAR_IDS,
  ...TRUCK_IDS,
] as const;

export const MAX_CARS = CAR_IDS.length; // 11 blocking cars
export const MAX_TRUCKS = TRUCK_IDS.length; // 4 blocking trucks

export interface VehicleAppearance {
  id: VehicleId;
  name: string;
  length: VehicleLength;
  body: string;
  roof: string;
  accent: string;
  window: string;
  textColor: string;
}

/**
 * Warm, tactile board-game palette harmonized with Open Game Shelf.
 */
export const VEHICLE_CATALOG: Record<VehicleId, VehicleAppearance> = {
  X: {
    id: 'X',
    name: 'Red Hero Car',
    length: 2,
    body: '#d9484e',
    roof: '#a82d33',
    accent: '#f5a3a7',
    window: '#191c1b',
    textColor: '#f3efe6',
  },
  A: {
    id: 'A',
    name: 'Sage Car',
    length: 2,
    body: '#8fa86b',
    roof: '#657a47',
    accent: '#c6cd7b',
    window: '#191c1b',
    textColor: '#191c1b',
  },
  B: {
    id: 'B',
    name: 'Terracotta Car',
    length: 2,
    body: '#d97a4a',
    roof: '#a6552e',
    accent: '#ffb382',
    window: '#191c1b',
    textColor: '#f3efe6',
  },
  C: {
    id: 'C',
    name: 'Sky Slate Car',
    length: 2,
    body: '#6fa4c9',
    roof: '#4a7a9c',
    accent: '#a8d1ee',
    window: '#191c1b',
    textColor: '#191c1b',
  },
  D: {
    id: 'D',
    name: 'Dusty Plum Car',
    length: 2,
    body: '#c97ba8',
    roof: '#96507a',
    accent: '#edadd0',
    window: '#191c1b',
    textColor: '#f3efe6',
  },
  E: {
    id: 'E',
    name: 'Lavender Car',
    length: 2,
    body: '#8b77bd',
    roof: '#624f91',
    accent: '#c4b5ed',
    window: '#191c1b',
    textColor: '#f3efe6',
  },
  F: {
    id: 'F',
    name: 'Pine Green Car',
    length: 2,
    body: '#4d7c5b',
    roof: '#33593f',
    accent: '#8ec49e',
    window: '#191c1b',
    textColor: '#f3efe6',
  },
  G: {
    id: 'G',
    name: 'Charcoal Car',
    length: 2,
    body: '#4a5250',
    roof: '#313836',
    accent: '#8f9996',
    window: '#191c1b',
    textColor: '#f3efe6',
  },
  H: {
    id: 'H',
    name: 'Warm Sand Car',
    length: 2,
    body: '#c9ae82',
    roof: '#9c8157',
    accent: '#ebd7b5',
    window: '#191c1b',
    textColor: '#191c1b',
  },
  I: {
    id: 'I',
    name: 'Amber Gold Car',
    length: 2,
    body: '#e6b850',
    roof: '#b58a2d',
    accent: '#f6d78b',
    window: '#191c1b',
    textColor: '#191c1b',
  },
  J: {
    id: 'J',
    name: 'Cedar Brown Car',
    length: 2,
    body: '#8c5f3f',
    roof: '#634027',
    accent: '#c49674',
    window: '#191c1b',
    textColor: '#f3efe6',
  },
  K: {
    id: 'K',
    name: 'Moss Olive Car',
    length: 2,
    body: '#6c7c42',
    roof: '#4d5a2b',
    accent: '#a9ba7b',
    window: '#191c1b',
    textColor: '#f3efe6',
  },
  O: {
    id: 'O',
    name: 'Ochre Truck',
    length: 3,
    body: '#d9a441',
    roof: '#a67924',
    accent: '#f2cc7e',
    window: '#191c1b',
    textColor: '#191c1b',
  },
  P: {
    id: 'P',
    name: 'Plum Truck',
    length: 3,
    body: '#8e5a9e',
    roof: '#663a75',
    accent: '#cca3d9',
    window: '#191c1b',
    textColor: '#f3efe6',
  },
  Q: {
    id: 'Q',
    name: 'Slate Blue Truck',
    length: 3,
    body: '#4f76a3',
    roof: '#35547a',
    accent: '#9fc2e6',
    window: '#191c1b',
    textColor: '#f3efe6',
  },
  R: {
    id: 'R',
    name: 'Teal Truck',
    length: 3,
    body: '#3e8a7f',
    roof: '#27635a',
    accent: '#9cd0ba',
    window: '#191c1b',
    textColor: '#f3efe6',
  },
};

export interface DifficultyMeta {
  tier: DifficultyTier;
  label: string;
  color: string;
  accent: string;
  minMoves: number;
  maxMoves: number;
}

export const DIFFICULTY_META: Record<DifficultyTier, DifficultyMeta> = {
  beginner: {
    tier: 'beginner',
    label: 'BEGINNER',
    color: '#16A34A',
    accent: '#DCFCE7',
    minMoves: 4,
    maxMoves: 10,
  },
  intermediate: {
    tier: 'intermediate',
    label: 'INTERMEDIATE',
    color: '#EA580C',
    accent: '#FFEDD5',
    minMoves: 11,
    maxMoves: 18,
  },
  advanced: {
    tier: 'advanced',
    label: 'ADVANCED',
    color: '#2563EB',
    accent: '#DBEAFE',
    minMoves: 19,
    maxMoves: 28,
  },
  expert: {
    tier: 'expert',
    label: 'EXPERT',
    color: '#DC2626',
    accent: '#FEE2E2',
    minMoves: 29,
    maxMoves: 39,
  },
  grandmaster: {
    tier: 'grandmaster',
    label: 'GRAND MASTER',
    color: '#6D28D9',
    accent: '#EDE9FE',
    minMoves: 40,
    maxMoves: 51,
  },
};

export function getDifficultyTier(moveCount: number): DifficultyTier {
  if (moveCount <= 10) return 'beginner';
  if (moveCount <= 18) return 'intermediate';
  if (moveCount <= 28) return 'advanced';
  if (moveCount <= 39) return 'expert';
  return 'grandmaster';
}

const DIRECTION_ARROW = {
  U: '↑',
  D: '↓',
  L: '←',
  R: '→',
} as const;

export function formatMove(move: Move): string {
  if (move.isExit) {
    return `${move.vehicleId}→💨`;
  }
  return `${move.vehicleId}${DIRECTION_ARROW[move.direction]}${move.steps}`;
}

export function applyMove(board: Board, move: Move): Board {
  return {
    vehicles: board.vehicles.map((v) => {
      if (v.id !== move.vehicleId) return v;
      if (move.direction === 'L') return { ...v, col: v.col - move.steps };
      if (move.direction === 'R') return { ...v, col: v.col + move.steps };
      if (move.direction === 'U') return { ...v, row: v.row - move.steps };
      return { ...v, row: v.row + move.steps };
    }),
  };
}
