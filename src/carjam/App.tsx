import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import './styles/app.css';
import './styles/print.css';
import type {
  DuplexFlip,
  MoveMode,
  PaperSize,
  PrintMode,
} from './components/GeneratorControls';
import { PrintSheet } from './components/PrintSheet';
import { RushHourCard } from './components/RushHourCard';
import { SingleCardMode } from './components/SingleCardMode';
import { SingleControls } from './components/SingleControls';
import { SolutionCardBack } from './components/SolutionCardBack';
import { DIFFICULTY_META, getDifficultyTier } from './engine/catalog';
import { decodeBoard, encodeBoard } from './engine/codec';
import { canonicalBoardKey } from './engine/generator';
import {
  TOTAL_TRACKED_PUZZLES,
  createEmptyProgress,
  formatProgressPct,
  getPreviousSolve,
  loadProgress,
  recordSolve,
  saveProgress,
  type ProgressData,
  type SolveRecord,
} from './engine/progress';
import {
  loadCardByDbIndex,
  pickBulkFromPuzzleDb,
  pickFromPuzzleDb,
} from './engine/puzzleDb';
import { solveBoard } from './engine/solver';
import type { PuzzleCard } from './engine/types';
import { CAR_JAM_PATH, cardUrl } from './links';
import { OfflinePack } from './OfflinePack';
import type { WorkerRequest, WorkerResponse } from './worker/generator.worker';

const AboutModal = lazy(() =>
  import('./components/AboutModal').then((m) => ({ default: m.AboutModal }))
);
const GeneratorControls = lazy(() =>
  import('./components/GeneratorControls').then((m) => ({
    default: m.GeneratorControls,
  }))
);
const ProgressModal = lazy(() =>
  import('./components/ProgressModal').then((m) => ({
    default: m.ProgressModal,
  }))
);
const SolutionModal = lazy(() =>
  import('./components/SolutionModal').then((m) => ({
    default: m.SolutionModal,
  }))
);

type AppMode = 'single' | 'bulk';

import { native, shareBase } from '../platform';
const QR_BASE_URL = new URL(CAR_JAM_PATH, shareBase()).href;
const CARJAM_RULES_TEXT =
  'Slide vehicles along their lanes to clear a path for the red car to reach the exit on the right. Cars (2 spaces) and trucks (3 spaces) can only move forward or backward along their row or column.';

export type CarJamMenuAction = {
  id: string;
  label: string;
  meta?: string;
  active?: boolean;
  onSelect: () => void;
};

export type CarJamProps = {
  embedded?: boolean;
  initialMode?: 'single' | 'bulk';
  initialCode?: string;
  onRegisterMenu?: (cfg: {
    title: string;
    rulesText: string;
    printable: boolean;
    extraActions: CarJamMenuAction[];
    onNewGame: () => void;
    onPrint: () => void;
    onBack: () => void;
  }) => void;
  onBack?: () => void;
};

function canMutateHistory(embedded: boolean): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.protocol === 'file:' || native) return false;
  if (window.location.pathname.endsWith('/index.html')) return false;
  if (embedded && !window.location.pathname.startsWith('/carjam')) return false;
  return true;
}
const PRINT_PREFS_STORAGE_KEY = 'carjam_print_prefs_v1';
const SEEN_BOARDS_STORAGE_KEY = 'carjam_seen_boards_v1';
const SKIP_SOLVED_STORAGE_KEY = 'carjam_skip_solved_v1';
const MAX_PERSISTED_SEEN = 150;

function loadSkipSolvedPref(): boolean {
  try {
    const raw = window.localStorage.getItem(SKIP_SOLVED_STORAGE_KEY);
    return raw === null ? true : raw !== '0';
  } catch {
    return true;
  }
}

function loadSeenBoardKeys(): Set<string> {
  try {
    const raw = window.localStorage.getItem(SEEN_BOARDS_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr)
      ? new Set(arr.filter((x): x is string => typeof x === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function saveSeenBoardKeys(keys: Set<string>): void {
  try {
    const recent = Array.from(keys).slice(-MAX_PERSISTED_SEEN);
    window.localStorage.setItem(SEEN_BOARDS_STORAGE_KEY, JSON.stringify(recent));
  } catch {
    // Ignore storage errors
  }
}

interface StoredPrintPrefs {
  printMode?: PrintMode;
  duplexFlip?: DuplexFlip;
  duplexOffsetYmm?: number;
  paperSize?: PaperSize;
  count?: number;
  showLetters?: boolean;
  showQrCodes?: boolean;
}

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function loadStoredPrintPrefs(): StoredPrintPrefs {
  try {
    const raw = window.localStorage.getItem(PRINT_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StoredPrintPrefs;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function buildPrintUrl(opts: {
  moveMode: MoveMode;
  exactMoves: number;
  minMoves: number;
  maxMoves: number;
  count: number;
  showLetters: boolean;
  showQrCodes: boolean;
}): string {
  const params = new URLSearchParams({ mode: 'print' });
  if (opts.moveMode === 'exact') {
    params.set('exact', String(opts.exactMoves));
  } else {
    params.set('min', String(opts.minMoves));
    params.set('max', String(opts.maxMoves));
  }
  params.set('count', String(opts.count));
  if (opts.showLetters) params.set('letters', '1');
  if (!opts.showQrCodes) params.set('qr', '0');
  return `${CAR_JAM_PATH}?${params.toString()}`;
}

function readInitialPrintParams() {
  const params = new URLSearchParams(window.location.search);
  const isPrintMode = params.get('mode') === 'print';
  const stored = loadStoredPrintPrefs();

  const exactParam = isPrintMode ? params.get('exact') : null;
  const minParam = isPrintMode ? params.get('min') : null;
  const maxParam = isPrintMode ? params.get('max') : null;
  const countParam = isPrintMode ? params.get('count') : null;
  const lettersParam = isPrintMode ? params.get('letters') : null;
  const qrParam = isPrintMode ? params.get('qr') : null;

  let moveMode: MoveMode = 'range';
  let exactMoves = 14;
  let minMoves = 11;
  let maxMoves = 18;

  if (exactParam !== null && !Number.isNaN(Number(exactParam))) {
    moveMode = 'exact';
    exactMoves = clampInt(Number(exactParam), 1, 51);
  } else if (minParam !== null || maxParam !== null) {
    moveMode = 'range';
    const parsedMin =
      minParam !== null && !Number.isNaN(Number(minParam))
        ? clampInt(Number(minParam), 1, 51)
        : 11;
    const parsedMax =
      maxParam !== null && !Number.isNaN(Number(maxParam))
        ? clampInt(Number(maxParam), 1, 51)
        : 18;
    minMoves = Math.min(parsedMin, parsedMax);
    maxMoves = Math.max(parsedMin, parsedMax);
  }

  const count =
    countParam !== null && !Number.isNaN(Number(countParam))
      ? clampInt(Number(countParam), 1, 90)
      : typeof stored.count === 'number'
        ? clampInt(stored.count, 1, 90)
        : 9;

  const showLetters =
    lettersParam !== null
      ? lettersParam === '1' || lettersParam === 'true'
      : Boolean(stored.showLetters);

  const showQrCodes =
    qrParam !== null
      ? qrParam !== '0' && qrParam !== 'false'
      : stored.showQrCodes ?? true;

  const printMode: PrintMode =
    stored.printMode === 'fronts' ||
    stored.printMode === 'duplex' ||
    stored.printMode === 'answer-key'
      ? stored.printMode
      : 'duplex';

  const duplexFlip: DuplexFlip =
    stored.duplexFlip === 'short-edge' || stored.duplexFlip === 'long-edge'
      ? stored.duplexFlip
      : 'long-edge';

  const duplexOffsetYmm =
    typeof stored.duplexOffsetYmm === 'number' &&
    !Number.isNaN(stored.duplexOffsetYmm)
      ? Math.max(-10, Math.min(10, stored.duplexOffsetYmm))
      : 0;

  const paperSize: PaperSize =
    stored.paperSize === 'a4' || stored.paperSize === 'letter'
      ? stored.paperSize
      : 'letter';

  return {
    moveMode,
    exactMoves,
    minMoves,
    maxMoves,
    count,
    showLetters,
    showQrCodes,
    printMode,
    duplexFlip,
    duplexOffsetYmm,
    paperSize,
  };
}

function decodeCardFromCode(
  codeParam: string | null | undefined,
  idSuffix = 'url'
): PuzzleCard | null {
  if (!codeParam) return null;
  const board = decodeBoard(codeParam);
  if (!board) return null;
  const sol = solveBoard(board);
  if (!sol.solvable) return null;
  const code = encodeBoard(board);
  return {
    id: `${code}-${idSuffix}`,
    cardNumber: 1,
    code,
    board,
    moves: sol.moves,
    moveCount: sol.moveCount,
    difficulty: getDifficultyTier(sol.moveCount),
  };
}

function loadInitialCardFromUrl(): PuzzleCard | null {
  return decodeCardFromCode(
    new URLSearchParams(window.location.search).get('code')
  );
}

function getModeFromUrl(): AppMode {
  const params = new URLSearchParams(window.location.search);
  return !params.get('code') && params.get('mode') === 'print' ? 'bulk' : 'single';
}

export const App: React.FC<CarJamProps> = ({
  embedded = false,
  initialMode,
  initialCode,
  onRegisterMenu,
  onBack,
}) => {
  const [initialUrlCard] = useState<PuzzleCard | null>(
    () => decodeCardFromCode(initialCode) ?? loadInitialCardFromUrl()
  );
  const [initialPrint] = useState(readInitialPrintParams);
  const [appMode, setAppMode] = useState<AppMode>(
    () => initialMode ?? getModeFromUrl()
  );
  const [showOptionsSheet, setShowOptionsSheet] = useState(false);
  const [showMoveRange, setShowMoveRange] = useState(false);

  // Shared generator settings (matched to URL card, print params, or default Intermediate 11–18)
  const [moveMode, setMoveMode] = useState<MoveMode>(() =>
    initialUrlCard ? 'range' : initialPrint.moveMode
  );
  const [exactMoves, setExactMoves] = useState(
    () => initialUrlCard?.moveCount ?? initialPrint.exactMoves
  );
  const [minMoves, setMinMoves] = useState(() => {
    if (!initialUrlCard) return initialPrint.minMoves;
    const meta = DIFFICULTY_META[initialUrlCard.difficulty];
    return Math.min(meta.minMoves, initialUrlCard.moveCount);
  });
  const [maxMoves, setMaxMoves] = useState(() => {
    if (!initialUrlCard) return initialPrint.maxMoves;
    const meta = DIFFICULTY_META[initialUrlCard.difficulty];
    return Math.max(meta.maxMoves, initialUrlCard.moveCount);
  });
  const [count, setCount] = useState(() => initialPrint.count);
  const [showLetters, setShowLetters] = useState(() => initialPrint.showLetters);

  // Single-card companion state
  const [singleCard, setSingleCard] = useState<PuzzleCard | null>(initialUrlCard);
  const singleSeenKeysRef = useRef<Set<string>>(loadSeenBoardKeys());
  const recordSeenBoard = useCallback((card: PuzzleCard) => {
    singleSeenKeysRef.current.add(canonicalBoardKey(card.board));
    saveSeenBoardKeys(singleSeenKeysRef.current);
  }, []);
  // Incremented ONLY when the user manually edits move controls in Single Card mode
  const [autoGenTick, setAutoGenTick] = useState(0);

  // Bulk deck state
  const [cards, setCards] = useState<PuzzleCard[]>([]);
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front');
  const [selectedCard, setSelectedCard] = useState<PuzzleCard | null>(null);
  const [showAbout, setShowAbout] = useState(false);
  const [showProgress, setShowProgress] = useState(false);
  const [progressData, setProgressData] = useState<ProgressData>(loadProgress);
  const progressRef = useRef<ProgressData>(progressData);
  progressRef.current = progressData;
  const [skipSolvedOnNewGame, setSkipSolvedOnNewGameState] =
    useState<boolean>(loadSkipSolvedPref);
  const skipSolvedRef = useRef<boolean>(skipSolvedOnNewGame);
  skipSolvedRef.current = skipSolvedOnNewGame;
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const setSkipSolvedOnNewGame = useCallback((v: boolean) => {
    setSkipSolvedOnNewGameState(v);
    try {
      window.localStorage.setItem(SKIP_SOLVED_STORAGE_KEY, v ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleCardSolved = useCallback(
    (card: PuzzleCard, playerMoves: number, isCleanOptimal: boolean) => {
      setProgressData((prev) => {
        const next = recordSolve(prev, card, playerMoves, isCleanOptimal);
        if (next !== prev) saveProgress(next);
        return next;
      });
    },
    []
  );

  const handleReplaceProgress = useCallback((next: ProgressData) => {
    setProgressData(next);
    saveProgress(next);
  }, []);

  const handleResetProgress = useCallback(() => {
    const empty = createEmptyProgress();
    setProgressData(empty);
    saveProgress(empty);
  }, []);

  // Print studio settings (printer calibration persisted in localStorage)
  const [printMode, setPrintMode] = useState<PrintMode>(() => initialPrint.printMode);
  const [duplexFlip, setDuplexFlip] = useState<DuplexFlip>(() => initialPrint.duplexFlip);
  const [duplexOffsetYmm, setDuplexOffsetYmm] = useState(() => initialPrint.duplexOffsetYmm);
  const [paperSize, setPaperSize] = useState<PaperSize>(() => initialPrint.paperSize);
  const [showQrCodes, setShowQrCodes] = useState(() => initialPrint.showQrCodes);

  // Persist printer & print-card preferences to localStorage
  useEffect(() => {
    try {
      const prefs: StoredPrintPrefs = {
        printMode,
        duplexFlip,
        duplexOffsetYmm,
        paperSize,
        count,
        showLetters,
        showQrCodes,
      };
      window.localStorage.setItem(PRINT_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage errors (e.g. private browsing)
    }
  }, [
    printMode,
    duplexFlip,
    duplexOffsetYmm,
    paperSize,
    count,
    showLetters,
    showQrCodes,
  ]);

  const switchAppMode = useCallback(
    (nextMode: AppMode) => {
      setAppMode(nextMode);
      if (!canMutateHistory(embedded)) return;
      const targetUrl =
        nextMode === 'bulk'
          ? buildPrintUrl({
              moveMode,
              exactMoves,
              minMoves,
              maxMoves,
              count,
              showLetters,
              showQrCodes,
            })
          : singleCard
            ? cardUrl(CAR_JAM_PATH, singleCard.code)
            : CAR_JAM_PATH;
      if (window.location.pathname + window.location.search !== targetUrl) {
        if (embedded) {
          window.history.replaceState(null, '', targetUrl);
        } else {
          window.history.pushState(null, '', targetUrl);
        }
      }
    },
    [
      count,
      embedded,
      exactMoves,
      maxMoves,
      minMoves,
      moveMode,
      showLetters,
      showQrCodes,
      singleCard,
    ]
  );

  // Keep the browser URL synced with the active puzzle or print deck settings.
  useEffect(() => {
    if (!canMutateHistory(embedded)) return;
    if (appMode === 'single') {
      if (!singleCard) return;
      const targetUrl = cardUrl(CAR_JAM_PATH, singleCard.code);
      if (window.location.pathname + window.location.search !== targetUrl) {
        window.history.replaceState(null, '', targetUrl);
      }
    } else {
      const targetUrl = buildPrintUrl({
        moveMode,
        exactMoves,
        minMoves,
        maxMoves,
        count,
        showLetters,
        showQrCodes,
      });
      if (window.location.pathname + window.location.search !== targetUrl) {
        window.history.replaceState(null, '', targetUrl);
      }
    }
  }, [
    embedded,
    appMode,
    singleCard,
    moveMode,
    exactMoves,
    minMoves,
    maxMoves,
    count,
    showLetters,
    showQrCodes,
  ]);

  // Worker state (fallback when offline or DB exhausted for an exact move count)
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState({ completed: 0, total: 0 });
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const requestTargetRef = useRef<AppMode>('single');

  // Update page title when switching between Play and Bulk & Print
  useEffect(() => {
    document.title =
      appMode === 'bulk'
        ? 'Car Jam Print Studio · Open Game Shelf'
        : 'Car Jam · Open Game Shelf';
  }, [appMode]);

  const syncControlsToCard = useCallback((card: PuzzleCard) => {
    const tierMeta = DIFFICULTY_META[card.difficulty];
    const nextMin = Math.min(tierMeta.minMoves, card.moveCount);
    const nextMax = Math.max(tierMeta.maxMoves, card.moveCount);
    setMoveMode('range');
    setExactMoves(card.moveCount);
    setMinMoves(nextMin);
    setMaxMoves(nextMax);
  }, []);

  useEffect(() => {
    if (embedded) return;
    const onPopState = () => {
      const nextMode = getModeFromUrl();
      setAppMode(nextMode);
      if (nextMode === 'single') {
        const cardFromUrl = loadInitialCardFromUrl();
        if (cardFromUrl) {
          setSingleCard(cardFromUrl);
          syncControlsToCard(cardFromUrl);
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [embedded, syncControlsToCard]);

  const handleSingleSetMoveMode = useCallback((m: MoveMode) => {
    setMoveMode(m);
    setAutoGenTick((t) => t + 1);
  }, []);

  const handleSingleSetExactMoves = useCallback((n: number) => {
    setExactMoves(n);
    setAutoGenTick((t) => t + 1);
  }, []);

  const handleSingleSetMinMoves = useCallback((n: number) => {
    setMinMoves(n);
    setAutoGenTick((t) => t + 1);
  }, []);

  const handleSingleSetMaxMoves = useCallback((n: number) => {
    setMaxMoves(n);
    setAutoGenTick((t) => t + 1);
  }, []);

  useEffect(() => {
    const worker = new Worker(
      new URL('./worker/generator.worker.ts', import.meta.url),
      { type: 'module' }
    );

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (msg.requestId !== requestIdRef.current) return;

      if (msg.type === 'progress') {
        if (requestTargetRef.current === 'single') {
          recordSeenBoard(msg.card);
          setSingleCard(msg.card);
        } else {
          setCards((prev) => [...prev, msg.card]);
        }
        setProgress({ completed: msg.completed, total: msg.total });
      } else if (msg.type === 'done') {
        setIsGenerating(false);
        if (msg.failedCount > 0 && !msg.cancelled) {
          setStatusNotice(
            `Generated ${msg.completed} of ${msg.total} cards. Try widening the move range for rare high move counts.`
          );
        } else {
          setStatusNotice(null);
        }
      }
    };

    workerRef.current = worker;

    // Only auto-load a starter card if not opened via a QR/share link (?code=...)
    if (!initialUrlCard) {
      const reqId = ++requestIdRef.current;
      requestTargetRef.current = 'single';
      setIsGenerating(true);
      setProgress({ completed: 0, total: 1 });

      const seenCopy = new Set(singleSeenKeysRef.current);
      pickFromPuzzleDb(
        11,
        18,
        seenCopy,
        1,
        skipSolvedRef.current ? progressRef.current.solvedDb : undefined
      ).then((dbCard) => {
        if (reqId !== requestIdRef.current) return;
        if (dbCard) {
          recordSeenBoard(dbCard);
          setSingleCard(dbCard);
          setIsGenerating(false);
          setProgress({ completed: 1, total: 1 });
        } else if (workerRef.current) {
          workerRef.current.postMessage({
            type: 'generate',
            requestId: reqId,
            count: 1,
            minMoves: 11,
            maxMoves: 18,
            pruneRedundant: true,
            startCardNumber: 1,
            existingKeys: Array.from(singleSeenKeysRef.current).slice(-MAX_PERSISTED_SEEN),
          } satisfies WorkerRequest);
        }
      });
    }

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, [initialUrlCard, recordSeenBoard]);

  const generateSingleCard = useCallback(() => {
    const reqId = ++requestIdRef.current;
    requestTargetRef.current = 'single';

    const targetMin = moveMode === 'exact' ? exactMoves : minMoves;
    const targetMax = moveMode === 'exact' ? exactMoves : maxMoves;

    setStatusNotice(null);
    setIsGenerating(true);
    setProgress({ completed: 0, total: 1 });

    // Try the 443k-puzzle static DB first via 4 KB HTTP Range request (< 5ms)
    const seenCopy = new Set(singleSeenKeysRef.current);
    pickFromPuzzleDb(
      targetMin,
      targetMax,
      seenCopy,
      1,
      skipSolvedRef.current ? progressRef.current.solvedDb : undefined
    ).then((dbCard) => {
      if (reqId !== requestIdRef.current) return;
      if (dbCard) {
        recordSeenBoard(dbCard);
        setSingleCard(dbCard);
        setIsGenerating(false);
        setProgress({ completed: 1, total: 1 });
        return;
      }

      // Offline or exhausted exact count: fall back seamlessly to live Web Worker
      if (!workerRef.current) {
        setIsGenerating(false);
        return;
      }
      const recentKeys = Array.from(singleSeenKeysRef.current).slice(-MAX_PERSISTED_SEEN);
      workerRef.current.postMessage({
        type: 'generate',
        requestId: reqId,
        count: 1,
        minMoves: targetMin,
        maxMoves: targetMax,
        pruneRedundant: true,
        startCardNumber: 1,
        existingKeys: recentKeys,
      } satisfies WorkerRequest);
    });
  }, [exactMoves, maxMoves, minMoves, moveMode, recordSeenBoard]);

  // Auto-generate a new single card ONLY when the user edits move controls
  useEffect(() => {
    if (autoGenTick === 0 || appMode !== 'single') return;

    const timer = window.setTimeout(() => {
      generateSingleCard();
    }, 250);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoGenTick]);

  const startBulkGeneration = useCallback(
    (append: boolean) => {
      const reqId = ++requestIdRef.current;
      requestTargetRef.current = 'bulk';
      const targetMin = moveMode === 'exact' ? exactMoves : minMoves;
      const targetMax = moveMode === 'exact' ? exactMoves : maxMoves;
      const baseCards = append ? cards : [];

      if (!append) {
        setCards([]);
      }

      setStatusNotice(null);
      setIsGenerating(true);
      setProgress({ completed: 0, total: count });

      const existingKeys = new Set(baseCards.map((c) => canonicalBoardKey(c.board)));
      const nextCardNum = append ? baseCards.length + 1 : 1;

      pickBulkFromPuzzleDb(count, targetMin, targetMax, existingKeys, nextCardNum).then(
        (dbCards) => {
          if (reqId !== requestIdRef.current) return;

          if (dbCards.length > 0) {
            setCards(append ? [...baseCards, ...dbCards] : dbCards);
            setProgress({ completed: dbCards.length, total: count });
          }

          const remaining = count - dbCards.length;
          if (remaining <= 0) {
            setIsGenerating(false);
            return;
          }

          // Top up any remaining cards via live Web Worker (e.g. offline or >1 card at exact 51 moves)
          if (!workerRef.current) {
            setIsGenerating(false);
            return;
          }
          workerRef.current.postMessage({
            type: 'generate',
            requestId: reqId,
            count: remaining,
            minMoves: targetMin,
            maxMoves: targetMax,
            pruneRedundant: true,
            startCardNumber: nextCardNum + dbCards.length,
            existingKeys: Array.from(existingKeys),
          } satisfies WorkerRequest);
        }
      );
    },
    [
      cards,
      count,
      exactMoves,
      maxMoves,
      minMoves,
      moveMode,
    ]
  );

  const cancelGeneration = () => {
    if (!workerRef.current) return;
    workerRef.current.postMessage({
      type: 'cancel',
      requestId: requestIdRef.current,
    } satisfies WorkerRequest);
    setIsGenerating(false);
  };

  const handleLookupCode = (rawInput: string): string | null => {
    // Support both raw puzzle codes (RH-...) and scanned deep-link URLs (?code=RH-...)
    let extracted = rawInput.trim();
    if (extracted.includes('://') || extracted.includes('code=')) {
      try {
        const parsed = new URL(
          extracted.startsWith('http') ? extracted : `https://example.com/${extracted}`
        );
        const param = parsed.searchParams.get('code');
        if (param) extracted = param;
      } catch {
        const match = extracted.match(/code=([^&\s]+)/i);
        if (match) extracted = decodeURIComponent(match[1]);
      }
    }

    const board = decodeBoard(extracted);
    if (!board) {
      return 'Invalid puzzle code or QR link. Check and try again.';
    }
    const sol = solveBoard(board);
    if (!sol.solvable) {
      return 'Decoded board is not solvable.';
    }
    const code = encodeBoard(board);
    const card: PuzzleCard = {
      id: `${code}-lookup-${Date.now()}`,
      cardNumber: 1,
      code,
      board,
      moves: sol.moves,
      moveCount: sol.moveCount,
      difficulty: getDifficultyTier(sol.moveCount),
    };
    if (appMode === 'single') {
      // Cancel any in-flight generation so it cannot overwrite the loaded puzzle
      if (workerRef.current && isGenerating) {
        workerRef.current.postMessage({
          type: 'cancel',
          requestId: requestIdRef.current,
        } satisfies WorkerRequest);
      }
      requestIdRef.current += 1;
      setIsGenerating(false);
      setSingleCard(card);
      syncControlsToCard(card);
    } else {
      setCards((prev) => [card, ...prev]);
      setSelectedCard(card);
    }
    return null;
  };

  const handlePlaySavedBoard = useCallback(
    (rec: SolveRecord) => {
      const board = decodeBoard(rec.code);
      if (!board) return;
      const sol = solveBoard(board);
      if (!sol.solvable) return;
      const code = encodeBoard(board);
      const card: PuzzleCard = {
        id: `${code}-replay-${Date.now()}`,
        cardNumber: 1,
        code,
        board,
        moves: sol.moves,
        moveCount: sol.moveCount,
        difficulty: getDifficultyTier(sol.moveCount),
        ...(rec.dbIndex !== undefined ? { dbIndex: rec.dbIndex } : {}),
      };
      requestIdRef.current += 1;
      setIsGenerating(false);
      setSingleCard(card);
      syncControlsToCard(card);
      setAppMode('single');
      setShowProgress(false);
    },
    [syncControlsToCard]
  );

  const handlePlayDbBoard = useCallback(
    async (moves: number, dbIndex: number) => {
      const card = await loadCardByDbIndex(moves, dbIndex);
      if (!card) return;
      requestIdRef.current += 1;
      setIsGenerating(false);
      setSingleCard(card);
      syncControlsToCard(card);
      setAppMode('single');
      setShowProgress(false);
    },
    [syncControlsToCard]
  );

  const displayCards = useMemo(() => {
    return [...cards].sort((a, b) => a.moveCount - b.moveCount);
  }, [cards]);

  const liveProgressTotals = useMemo(() => {
    let solved = 0;
    let optimal = 0;
    for (const arr of Object.values(progressData.solvedDb)) solved += arr.length;
    for (const arr of Object.values(progressData.solvedCustom)) solved += arr.length;
    for (const arr of Object.values(progressData.optimalDb)) optimal += arr.length;
    for (const arr of Object.values(progressData.optimalCustom)) optimal += arr.length;
    return {
      solved,
      optimal,
      pctText: formatProgressPct(solved, TOTAL_TRACKED_PUZZLES),
    };
  }, [progressData]);

  useEffect(() => {
    try {
      const { solved, optimal } = liveProgressTotals;
      localStorage.setItem('ogs:carjam:stats', JSON.stringify({ solved, optimal }));
    } catch { /* storage is optional */ }
  }, [liveProgressTotals]);

  const currentPreviousSolve = useMemo(
    () => (singleCard ? getPreviousSolve(progressData, singleCard.board) : null),
    [progressData, singleCard]
  );

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  useEffect(() => {
    if (!onRegisterMenu) return;
    const extraActions: CarJamMenuAction[] = [
      {
        id: 'progress',
        label: 'Progress & Stats',
        meta: `${liveProgressTotals.solved.toLocaleString()} solved · ★${liveProgressTotals.optimal.toLocaleString()}`,
        onSelect: () => setShowProgress(true),
      },
      ...(appMode === 'single'
        ? [
            {
              id: 'move-range',
              label: showMoveRange ? 'Hide move range' : 'Show move range',
              meta:
                moveMode === 'exact'
                  ? `${exactMoves}`
                  : `${minMoves}–${maxMoves}`,
              active: showMoveRange,
              onSelect: () => setShowMoveRange((v) => !v),
            },
          ]
        : []),
      {
        id: 'toggle-mode',
        label:
          appMode === 'single'
            ? 'Print Studio (Bulk & Print)'
            : 'Back to Single Play',
        onSelect: () => switchAppMode(appMode === 'single' ? 'bulk' : 'single'),
      },
    ];
    onRegisterMenu({
      title: 'Car Jam',
      rulesText: CARJAM_RULES_TEXT,
      printable: true,
      extraActions,
      onNewGame: () => {
        if (appMode === 'bulk') {
          startBulkGeneration(false);
        } else {
          generateSingleCard();
        }
      },
      onPrint: handlePrint,
      onBack: onBack ?? (() => {}),
    });
  }, [
    onRegisterMenu,
    onBack,
    appMode,
    liveProgressTotals.solved,
    liveProgressTotals.optimal,
    showMoveRange,
    moveMode,
    exactMoves,
    minMoves,
    maxMoves,
    switchAppMode,
    startBulkGeneration,
    generateSingleCard,
    handlePrint,
  ]);

  const pageCount = Math.ceil(displayCards.length / 9);
  const totalPrintedPages =
    printMode === 'fronts' ? pageCount : pageCount * 2;
  const DeckStageTag = embedded ? 'div' : 'main';

  return (
    <div
      className={`app-root mode-${appMode}${embedded ? ' embedded' : ''}`}
      data-game-palette="crimson"
    >
      {!embedded && (
        <header className="cj-top-strip no-print">
          <a href="/" className="cj-back-link" aria-label="Back to Open Game Shelf">
            <span aria-hidden="true">‹</span>
            <span>Shelf</span>
          </a>
          <span className="cj-strip-title">Car Jam</span>
          <div className="cj-strip-actions">
            <button
              type="button"
              className="cj-help-btn"
              onClick={() => setShowAbout(true)}
              aria-label="About Car Jam"
            >
              ?
            </button>
            <button
              type="button"
              className="cj-help-btn"
              onClick={() => setShowOptionsSheet(true)}
              aria-label="Game options"
            >
              ⋯
            </button>
          </div>
        </header>
      )}
      <div className="carjam-workspace no-print">
        <aside className={`workspace-rail${showMoveRange ? ' show-range' : ''}`} aria-label="Car Jam tools">
          <header className="top-nav no-print">
            <div className="top-nav-left">
              <button
                type="button"
                className="top-nav-brand"
                onClick={() => setShowAbout(true)}
                title="About Car Jam & Credits"
                aria-label="About Car Jam and credits"
              >
                <img src="/carjam/logo.svg" alt="Car Jam logo" className="brand-logo" />
              </button>
              <div className="workbench-brand">
                <h1>Car Jam</h1>
                <p>Traffic puzzle workbench</p>
              </div>
            </div>
            <nav className="mode-tabs" aria-label="App Mode">
              <button
                type="button"
                aria-pressed={appMode === 'single'}
                onClick={() => switchAppMode('single')}
              >
                Single Card &amp; Play
              </button>
              <button
                type="button"
                aria-pressed={appMode === 'bulk'}
                onClick={() => switchAppMode('bulk')}
              >
                Bulk &amp; Print
              </button>
            </nav>

            <button
              type="button"
              className="progress-pill-btn"
              onClick={() => setShowProgress(true)}
              title="Your Progress & Stats"
              aria-label={`Your progress: ${liveProgressTotals.solved} solved, ${liveProgressTotals.optimal} optimal`}
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 16 16"
                fill="currentColor"
                aria-hidden="true"
              >
                <rect x="1.5" y="9" width="3" height="5.5" rx="0.8" />
                <rect x="6.5" y="5" width="3" height="9.5" rx="0.8" />
                <rect x="11.5" y="1.5" width="3" height="13" rx="0.8" />
              </svg>
              <span className="progress-pill-label">Progress</span>
              <span className="progress-pill-count">
                {liveProgressTotals.solved.toLocaleString()} ({liveProgressTotals.pctText})
              </span>
              <span className="progress-pill-sep">·</span>
              <span className="progress-pill-star">
                ★{liveProgressTotals.optimal.toLocaleString()}
              </span>
            </button>
          </header>
          {appMode === 'single' ? (
            <SingleControls
              moveMode={moveMode}
              setMoveMode={handleSingleSetMoveMode}
              exactMoves={exactMoves}
              setExactMoves={handleSingleSetExactMoves}
              minMoves={minMoves}
              setMinMoves={handleSingleSetMinMoves}
              maxMoves={maxMoves}
              setMaxMoves={handleSingleSetMaxMoves}
            />
          ) : (
            <Suspense fallback={<p className="rail-heading" role="status">Loading deck tools…</p>}>
              <GeneratorControls
                moveMode={moveMode}
                setMoveMode={setMoveMode}
                exactMoves={exactMoves}
                setExactMoves={setExactMoves}
                minMoves={minMoves}
                setMinMoves={setMinMoves}
                maxMoves={maxMoves}
                setMaxMoves={setMaxMoves}
                count={count}
                setCount={setCount}
                showLetters={showLetters}
                setShowLetters={setShowLetters}
                showQrCodes={showQrCodes}
                setShowQrCodes={setShowQrCodes}
                isGenerating={isGenerating}
                progress={progress}
                onGenerate={() => startBulkGeneration(false)}
                onAppend={() => startBulkGeneration(true)}
                onCancel={cancelGeneration}
                onLookupCode={handleLookupCode}
              />
            </Suspense>
          )}
        </aside>

        {appMode === 'single' ? (
          <SingleCardMode
            embedded={embedded}
            card={singleCard}
            shareUrl={
              singleCard
                ? cardUrl(QR_BASE_URL, singleCard.code)
                : ''
            }
            isGenerating={isGenerating}
            onGenerateOne={generateSingleCard}
            onCancel={cancelGeneration}
            onOpenSolution={(c) => setSelectedCard(c)}
            onLookupCode={handleLookupCode}
            onCardSolved={handleCardSolved}
            previousSolve={currentPreviousSolve}
          />
        ) : (
          <DeckStageTag className="deck-stage no-print">
            <header className="deck-heading">
              <p className="workbench-kicker">Paper puzzles · 9 cards per sheet</p>
              <h2>Print studio</h2>
              <p>Build a deck, preview both sides, and print at actual size.</p>
            </header>

            <section className="print-settings" aria-labelledby="printer-settings-title">
              <h3 id="printer-settings-title">Printer setup</h3>
              <div className="toolbar-print">
                <select
                  value={printMode}
                  onChange={(e) => setPrintMode(e.target.value as PrintMode)}
                  aria-label="Print mode"
                >
                  <option value="duplex">Duplex (Front + Mirrored Back)</option>
                  <option value="fronts">Fronts Only</option>
                  <option value="answer-key">
                    Fronts + Separate Answer Key
                  </option>
                </select>

                {printMode === 'duplex' && (
                  <>
                    <select
                      value={duplexFlip}
                      onChange={(e) =>
                        setDuplexFlip(e.target.value as DuplexFlip)
                      }
                      aria-label="Duplex flip edge"
                    >
                      <option value="long-edge">Flip Long Edge</option>
                      <option value="short-edge">Flip Short Edge</option>
                    </select>
                    <label
                      className="duplex-offset-field"
                      title="Nudge back page up (-) or down (+) in mm to match your printer's duplex alignment"
                    >
                      <span>Back Y</span>
                      <input
                        type="number"
                        step={0.5}
                        min={-10}
                        max={10}
                        value={duplexOffsetYmm}
                        onChange={(e) =>
                          setDuplexOffsetYmm(Number(e.target.value) || 0)
                        }
                      />
                      <span>mm</span>
                    </label>
                  </>
                )}

                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value as PaperSize)}
                  aria-label="Paper size"
                >
                  <option value="letter">US Letter</option>
                  <option value="a4">A4</option>
                </select>

                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handlePrint}
                  disabled={displayCards.length === 0 || isGenerating}
                >
                  🖨 Print ({totalPrintedPages} pg)
                </button>
              </div>
            </section>

            <div className="print-tip-bar">
              <span>
                Exact ThinkFun card scale: <strong>56 × 87 mm</strong> (9 cards
                per sheet). Set Scale to <strong>100%</strong> &amp; enable{' '}
                <strong>Background Graphics</strong>.
              </span>
              {displayCards.length > 0 && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setCards([])}
                  disabled={isGenerating}
                >
                  Clear Deck
                </button>
              )}
            </div>

            <div className="deck-preview-bar">
              <h3>
                Deck Preview{' '}
                <span className="deck-count-pill">
                  {displayCards.length} card
                  {displayCards.length === 1 ? '' : 's'}
                </span>
              </h3>
              <div className="segmented compact">
                <button
                  type="button"
                  className={previewSide === 'front' ? 'active' : ''}
                  aria-pressed={previewSide === 'front'}
                  onClick={() => setPreviewSide('front')}
                >
                  Fronts
                </button>
                <button
                  type="button"
                  className={previewSide === 'back' ? 'active' : ''}
                  aria-pressed={previewSide === 'back'}
                  onClick={() => setPreviewSide('back')}
                >
                  Solution Backs
                </button>
              </div>
            </div>

            {statusNotice && (
              <div className="notice-banner">{statusNotice}</div>
            )}

            {displayCards.length === 0 && !isGenerating ? (
              <div className="empty-state">
                <h3>No cards in deck yet</h3>
                <p>
                  Choose an exact move count or difficulty range in Deck setup and
                  click <strong>Generate New Deck</strong>.
                </p>
              </div>
            ) : (
              <div className="cards-grid">
                {displayCards.map((card) => (
                  <div key={card.id} className="card-cell">
                    {previewSide === 'front' ? (
                      <RushHourCard
                        card={card}
                        showLetters={showLetters}
                        qrUrl={
                          showQrCodes
                            ? cardUrl(QR_BASE_URL, card.code)
                            : undefined
                        }
                        onClick={() => setSelectedCard(card)}
                      />
                    ) : (
                      <SolutionCardBack
                        card={card}
                        onClick={() => setSelectedCard(card)}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </DeckStageTag>
        )}

        <OfflinePack />
      </div>

      {showOptionsSheet && (
        <div
          className="cj-sheet-backdrop no-print"
          role="presentation"
          onClick={() => setShowOptionsSheet(false)}
        >
          <div
            className="cj-bottom-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Car Jam options"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="cj-sheet-handle" />
            <div className="cj-sheet-head">
              <h2>Car Jam</h2>
              <button
                type="button"
                className="cj-sheet-close"
                aria-label="Close options"
                onClick={() => setShowOptionsSheet(false)}
              >
                ×
              </button>
            </div>
            <div className="cj-sheet-actions">
              <button
                type="button"
                onClick={() => {
                  setShowOptionsSheet(false);
                  setShowProgress(true);
                }}
              >
                <span>Progress &amp; Stats</span>
                <small>
                  {liveProgressTotals.solved.toLocaleString()} solved · ★
                  {liveProgressTotals.optimal.toLocaleString()}
                </small>
              </button>
              {appMode === 'single' && (
                <button
                  type="button"
                  className={showMoveRange ? 'active' : undefined}
                  aria-pressed={showMoveRange}
                  onClick={() => {
                    setShowMoveRange((v) => !v);
                    setShowOptionsSheet(false);
                  }}
                >
                  <span>{showMoveRange ? 'Hide move range' : 'Show move range'}</span>
                  <small>{moveMode === 'exact' ? `${exactMoves}` : `${minMoves}–${maxMoves}`}</small>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowOptionsSheet(false);
                  switchAppMode(appMode === 'single' ? 'bulk' : 'single');
                }}
              >
                <span>{appMode === 'single' ? 'Print Studio (Bulk & Print)' : 'Back to Single Play'}</span>
                <span aria-hidden="true">⎙</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowOptionsSheet(false);
                  setShowAbout(true);
                }}
              >
                <span>About &amp; Credits</span>
                <span aria-hidden="true">?</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {!embedded && (
        <footer className="ogs-shell-footer no-print">
          Games run in your browser.<span>opengameshelf.org</span>
        </footer>
      )}

      {selectedCard && (
        <Suspense fallback={null}>
          <SolutionModal
            card={selectedCard}
            showLetters={appMode === 'single' ? false : showLetters}
            onClose={() => setSelectedCard(null)}
          />
        </Suspense>
      )}

      {showAbout && (
        <Suspense fallback={null}>
          <AboutModal onClose={() => setShowAbout(false)} />
        </Suspense>
      )}

      {showProgress && (
        <Suspense fallback={null}>
          <ProgressModal
            progress={progressData}
            skipSolvedOnNewGame={skipSolvedOnNewGame}
            setSkipSolvedOnNewGame={setSkipSolvedOnNewGame}
            onPlaySavedBoard={handlePlaySavedBoard}
            onPlayDbBoard={handlePlayDbBoard}
            onReplaceProgress={handleReplaceProgress}
            onResetProgress={handleResetProgress}
            onClose={() => setShowProgress(false)}
          />
        </Suspense>
      )}

      {/* Hidden on screen; rendered only when idle in bulk mode or single-card printing */}
      {!isGenerating &&
        ((appMode === 'bulk' && displayCards.length > 0) ||
          (appMode === 'single' && singleCard !== null)) && (
          <PrintSheet
            cards={appMode === 'bulk' ? displayCards : singleCard ? [singleCard] : []}
            showLetters={showLetters}
            qrBaseUrl={showQrCodes ? QR_BASE_URL : undefined}
            printMode={printMode}
            duplexFlip={duplexFlip}
            duplexOffsetYmm={duplexOffsetYmm}
            paperSize={paperSize}
          />
        )}
    </div>
  );
};

export default App;