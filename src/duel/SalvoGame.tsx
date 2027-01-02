import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SALVO_SIZE,
  SHIP_LENGTHS,
  autoPlaceFleet,
  fleetDestroyed,
  resolveVolley,
  survivingShips,
  validFleet,
  type Fleet,
  type ShotResult,
} from "./salvo";
import {
  advanceEnvelope,
  createMatch,
  detectInAppBrowser,
  exportMatchBackup,
  importMatchBackup,
  openEnvelope,
  PassphraseRequiredError,
} from "../crypto/envelope";
import { shareBase } from "../platform";
import { shareTurn } from "../share";
import { GameFrame } from "../components/GameFrame";
import { PrivacyVeil } from "../components/PrivacyVeil";
import type { GameMenuConfig } from "../shell/gameMenu";
import { playTap, playWin } from "../shell/sound";
import { hapticTap } from "../shell/storage";
import type { LiveTransport } from "../transport/types";
import { pickSalvoVolley, placeAiFleet } from "./salvoAi";
import "./duel.css";

export type SalvoSaveData = {
  mode: "local" | "solo";
  fleets: [Fleet, Fleet];
  shotsBy: [number[], number[]];
  turn: 0 | 1;
};

type Props = {
  mode: "local" | "mail" | "live" | "solo";
  vsAi?: boolean;
  host?: boolean;
  transport?: LiveTransport;
  fragment?: string;
  saved?: SalvoSaveData;
  onSave?: (data: SalvoSaveData) => void;
  onClearSave?: () => void;
  onDone?: () => void;
};

type LiveSalvoMsg =
  | { type: "salvo-ready" }
  | { type: "salvo-reset" }
  | { type: "salvo-volley"; cells: number[] }
  | {
      type: "salvo-result";
      volley: number[];
      results: ShotResult[];
      shipsLeft: number;
      destroyed: boolean;
    };

type PublicSalvo = {
  phase: "join" | "play" | "done";
  winner: 0 | 1 | null;
  lastVolley: number[];
  lastResults: ShotResult[];
  shotsBy: [number[], number[]];
  resultsFor: [ShotResult[], ShotResult[]];
  shipsLeft: [number, number];
};

type PrivateSalvo = {
  fleet: Fleet;
};

const emptyPublic = (): PublicSalvo => ({
  phase: "join",
  winner: null,
  lastVolley: [],
  lastResults: [],
  shotsBy: [[], []],
  resultsFor: [[], []],
  shipsLeft: [3, 3],
});

function hydrateLocalSalvo(saved: SalvoSaveData): PublicSalvo {
  const res0 = resolveVolley(saved.fleets[1], [], saved.shotsBy[0]);
  const res1 = resolveVolley(saved.fleets[0], [], saved.shotsBy[1]);
  const left0 = survivingShips(saved.fleets[0], saved.shotsBy[1]);
  const left1 = survivingShips(saved.fleets[1], saved.shotsBy[0]);
  const done = left0 === 0 || left1 === 0;
  return {
    phase: done
      ? "done"
      : saved.shotsBy[0].length > 0 || saved.shotsBy[1].length > 0
        ? "play"
        : "join",
    winner: left1 === 0 ? 0 : left0 === 0 ? 1 : null,
    lastVolley: [],
    lastResults: [],
    shotsBy: [[...saved.shotsBy[0]], [...saved.shotsBy[1]]],
    resultsFor: [res0, res1],
    shipsLeft: [left0, left1],
  };
}

const coords = (c: number) =>
  `${"ABCDEF"[Math.floor(c / SALVO_SIZE)]}${(c % SALVO_SIZE) + 1}`;

function FleetGrid({
  fleet,
  shots,
  results,
  selected,
  onToggle,
  disabled,
  label,
}: {
  fleet?: Fleet;
  shots?: number[];
  results?: ShotResult[];
  selected?: number[];
  onToggle?: (cell: number) => void;
  disabled?: boolean;
  label: string;
}) {
  const shipSet = new Set(fleet ? fleet.flat() : []);
  const shotSet = new Set(shots ?? []);
  const resultMap = new Map((results ?? []).map((r) => [r.cell, r]));
  const selSet = new Set(selected ?? []);
  return (
    <div
      className="salvo-grid"
      role="group"
      aria-label={label}
      style={{ gridTemplateColumns: `repeat(${SALVO_SIZE}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: SALVO_SIZE * SALVO_SIZE }, (_, i) => {
        const res = resultMap.get(i);
        const isShip = shipSet.has(i);
        const isShot = shotSet.has(i);
        const isSel = selSet.has(i);
        const cls = res
          ? res.hit
            ? "salvo-cell hit"
            : "salvo-cell miss"
          : isSel
            ? "salvo-cell aim"
            : isShip
              ? isShot
                ? "salvo-cell hit"
                : "salvo-cell ship"
              : isShot
                ? "salvo-cell miss"
                : "salvo-cell";
        const glyph = res
          ? res.hit
            ? "✦"
            : "·"
          : isSel
            ? "◎"
            : isShip
              ? isShot
                ? "✦"
                : "■"
              : isShot
                ? "·"
                : "";
        return (
          <button
            key={i}
            type="button"
            className={cls}
            disabled={
              disabled ||
              (!onToggle && !isShip) ||
              (Boolean(onToggle) && (isShot || res !== undefined))
            }
            aria-label={`${coords(i)}${res ? (res.hit ? ", hit" : ", miss") : isSel ? ", targeted" : isShip ? ", ship" : ""}`}
            aria-pressed={isSel || undefined}
            onClick={() => onToggle?.(i)}
          >
            {glyph}
          </button>
        );
      })}
    </div>
  );
}

export default function Salvo({
  mode,
  vsAi,
  host,
  transport,
  fragment,
  saved,
  onSave,
  onClearSave,
  onDone,
}: Props) {
  const isMail = mode === "mail";
  const isLive = mode === "live";
  const isSolo = mode === "solo" || Boolean(vsAi) || saved?.mode === "solo";
  const inApp = isMail && detectInAppBrowser();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [gameId, setGameId] = useState("");
  const [seat, setSeat] = useState<0 | 1>(isLive ? (host ? 0 : 1) : 0);
  const [turn, setTurn] = useState(0);
  const [pub, setPub] = useState<PublicSalvo>(() =>
    !isMail && !isLive && saved ? hydrateLocalSalvo(saved) : emptyPublic(),
  );
  const [myFleet, setMyFleet] = useState<Fleet>(() => autoPlaceFleet());
  const [aim, setAim] = useState<number[]>([]);
  const [out, setOut] = useState("");
  const [shareNote, setShareNote] = useState("");
  const [mobileBoard, setMobileBoard] = useState<"enemy" | "own">("enemy");

  // Live P2P / BLE state
  const [liveFleetLocked, setLiveFleetLocked] = useState(false);
  const [peerFleetLocked, setPeerFleetLocked] = useState(false);
  const [liveTurn, setLiveTurn] = useState<0 | 1>(0);

  // Local / solo state
  const [localFleets, setLocalFleets] = useState<[Fleet, Fleet]>(() =>
    !isMail && !isLive && saved
      ? [[...saved.fleets[0]], [...saved.fleets[1]]]
      : [autoPlaceFleet(), isSolo ? placeAiFleet() : autoPlaceFleet()],
  );
  const [localReady, setLocalReady] = useState(() => isSolo);
  const [localTurn, setLocalTurn] = useState<0 | 1>(() =>
    !isMail && !isLive && saved ? saved.turn : 0,
  );

  // Backup/restore state for in-app browser recovery
  const [passphrase, setPassphrase] = useState("");
  const [backupText, setBackupText] = useState("");
  const [backupMsg, setBackupMsg] = useState("");
  const [needsSyncPass, setNeedsSyncPass] = useState(false);
  const [syncPassInput, setSyncPassInput] = useState("");
  const [unlockAttempt, setUnlockAttempt] = useState<string | undefined>(
    undefined,
  );

  const onDoneRef = useRef(onDone);
  const onSaveRef = useRef(onSave);
  const onClearSaveRef = useRef(onClearSave);
  onDoneRef.current = onDone;
  onSaveRef.current = onSave;
  onClearSaveRef.current = onClearSave;

  useEffect(() => {
    if (!isMail || !fragment) return;
    let cancelled = false;
    setBusy(true);
    setNeedsSyncPass(false);
    openEnvelope<PublicSalvo, PrivateSalvo>(fragment, unlockAttempt)
      .then((opened) => {
        if (cancelled) return;
        setError("");
        setGameId(opened.gameId);
        setSeat(opened.seat);
        setTurn(opened.turn);
        setPub(opened.publicState);
        if (opened.privateState?.fleet) {
          setMyFleet(opened.privateState.fleet);
        } else {
          setMyFleet(autoPlaceFleet());
        }
        if (opened.publicState.phase === "done") onDoneRef.current?.();
      })
      .catch((err) => {
        if (!cancelled) {
          if (err instanceof PassphraseRequiredError) {
            setNeedsSyncPass(true);
          }
          setError(
            err instanceof Error
              ? err.message
              : "Could not open this Salvo Fleet link.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isMail, fragment, onDone, unlockAttempt]);

  const activeSeat = isMail || isLive ? seat : isSolo ? 0 : localTurn;
  const enemySeat: 0 | 1 = activeSeat === 0 ? 1 : 0;
  const activeFleet = isMail || isLive ? myFleet : localFleets[activeSeat];
  const myShots = pub.shotsBy[activeSeat];
  const myResults = pub.resultsFor[activeSeat];
  const enemyShots = pub.shotsBy[enemySeat];
  const myShipsLeft = survivingShips(activeFleet, enemyShots);
  const maxShots = Math.max(1, myShipsLeft);
  const botAiming = isSolo && !isMail && !isLive && pub.phase !== "done" && localTurn === 1;

  const resetMatchState = useCallback(
    (notifyPeer = false) => {
      setError("");
      setAim([]);
      setShareNote("");
      setMobileBoard("enemy");
      setPub(emptyPublic());
      onClearSaveRef.current?.();
      if (isLive) {
        setMyFleet(autoPlaceFleet());
        setLiveFleetLocked(false);
        setPeerFleetLocked(false);
        setLiveTurn(0);
        if (notifyPeer && transport) {
          void transport.send({ type: "salvo-reset" } satisfies LiveSalvoMsg);
        }
      } else if (isMail) {
        setMyFleet(autoPlaceFleet());
        setGameId("");
        setSeat(0);
        setTurn(0);
        setOut("");
        if (fragment) {
          try {
            history.replaceState(null, "", location.pathname);
          } catch {
            // ignore history errors
          }
        }
      } else {
        setLocalFleets([
          autoPlaceFleet(),
          isSolo ? placeAiFleet() : autoPlaceFleet(),
        ]);
        setLocalTurn(0);
        setLocalReady(isSolo);
      }
    },
    [isLive, isMail, isSolo, transport, fragment],
  );

  useEffect(() => {
    if (!isLive || !transport) return;
    const unsub = transport.onMessage((payload) => {
      if (!payload || typeof payload !== "object") return;
      const msg = payload as LiveSalvoMsg;
      if (msg.type === "salvo-reset") {
        resetMatchState(false);
        return;
      }
      if (msg.type === "salvo-ready") {
        setPeerFleetLocked(true);
        return;
      }
      if (msg.type === "salvo-volley" && Array.isArray(msg.cells)) {
        const incoming = msg.cells;
        const results = resolveVolley(myFleet, pub.shotsBy[enemySeat], incoming);
        const updatedEnemyShots = [...pub.shotsBy[enemySeat], ...incoming];
        const left = survivingShips(myFleet, updatedEnemyShots);
        const destroyed = fleetDestroyed(myFleet, updatedEnemyShots);
        setPub((prev) => {
          const nextShots: [number[], number[]] = [
            [...prev.shotsBy[0]],
            [...prev.shotsBy[1]],
          ];
          nextShots[enemySeat] = [...nextShots[enemySeat], ...incoming];
          const nextRes: [ShotResult[], ShotResult[]] = [
            [...prev.resultsFor[0]],
            [...prev.resultsFor[1]],
          ];
          nextRes[enemySeat] = [...nextRes[enemySeat], ...results];
          const nextShips: [number, number] = [
            ...prev.shipsLeft,
          ] as [number, number];
          nextShips[activeSeat] = left;
          return {
            phase: destroyed ? "done" : "play",
            winner: destroyed ? enemySeat : null,
            lastVolley: incoming,
            lastResults: results,
            shotsBy: nextShots,
            resultsFor: nextRes,
            shipsLeft: nextShips,
          };
        });
        if (destroyed) {
          playWin();
          onDoneRef.current?.();
        } else {
          setLiveTurn(activeSeat);
        }
        void transport.send({
          type: "salvo-result",
          volley: incoming,
          results,
          shipsLeft: left,
          destroyed,
        } satisfies LiveSalvoMsg);
        return;
      }
      if (msg.type === "salvo-result" && Array.isArray(msg.results)) {
        setPub((prev) => {
          const nextRes: [ShotResult[], ShotResult[]] = [
            [...prev.resultsFor[0]],
            [...prev.resultsFor[1]],
          ];
          nextRes[activeSeat] = [...nextRes[activeSeat], ...msg.results];
          const nextShips: [number, number] = [
            ...prev.shipsLeft,
          ] as [number, number];
          nextShips[enemySeat] = msg.shipsLeft;
          return {
            ...prev,
            phase: msg.destroyed ? "done" : "play",
            winner: msg.destroyed ? activeSeat : null,
            lastVolley: msg.volley,
            lastResults: msg.results,
            resultsFor: nextRes,
            shipsLeft: nextShips,
          };
        });
        if (msg.destroyed) {
          playWin();
          onDoneRef.current?.();
        } else {
          setLiveTurn(enemySeat);
        }
      }
    });
    return unsub;
  }, [isLive, transport, myFleet, pub, activeSeat, enemySeat, resetMatchState]);

  const handleNewGame = useCallback(() => {
    playTap();
    hapticTap();
    resetMatchState(true);
  }, [resetMatchState]);

  const menu = useMemo<GameMenuConfig>(
    () => ({
      title: "Salvo Fleet",
      printable: false,
      rulesText: isMail
        ? `Hide 3 ships (sizes ${SHIP_LENGTHS.join(", ")}) on your 6×6 grid. Each turn fire 1 shot per surviving ship until an entire fleet is sunk. By message uses zero-setup v2 encrypted links.`
        : `Hide 3 ships (sizes ${SHIP_LENGTHS.join(", ")}) on your 6×6 grid. Each turn fire 1 shot per surviving ship until an entire fleet is sunk.`,
      onNewGame: handleNewGame,
    }),
    [isMail, handleNewGame],
  );

  function shuffleFleet() {
    playTap();
    hapticTap();
    if (!isMail && !isLive) {
      setLocalFleets(([_, f1]) => [autoPlaceFleet(), f1]);
      return;
    }
    setMyFleet(autoPlaceFleet());
  }

  function lockLiveFleet() {
    if (!transport || !validFleet(myFleet)) return;
    playTap();
    hapticTap();
    setLiveFleetLocked(true);
    void transport.send({ type: "salvo-ready" } satisfies LiveSalvoMsg);
  }

  function fireLiveVolley() {
    if (!transport || aim.length === 0 || aim.length > maxShots) return;
    playTap();
    hapticTap();
    const volley = [...aim];
    setAim([]);
    setPub((prev) => {
      const nextShots: [number[], number[]] = [
        [...prev.shotsBy[0]],
        [...prev.shotsBy[1]],
      ];
      nextShots[activeSeat] = [...nextShots[activeSeat], ...volley];
      return {
        ...prev,
        shotsBy: nextShots,
      };
    });
    setLiveTurn(enemySeat);
    void transport.send({
      type: "salvo-volley",
      cells: volley,
    } satisfies LiveSalvoMsg);
  }

  function toggleTarget(cell: number) {
    playTap();
    hapticTap();
    setAim((prev) => {
      if (prev.includes(cell)) return prev.filter((c) => c !== cell);
      if (prev.length >= maxShots) return prev;
      return [...prev, cell];
    });
  }

  async function startMailMatch() {
    if (!validFleet(myFleet)) return setError("Place all 3 ships first.");
    playTap();
    hapticTap();
    setBusy(true);
    setError("");
    try {
      const created = await createMatch<PublicSalvo, PrivateSalvo>(
        "salvo",
        emptyPublic(),
        { fleet: myFleet },
      );
      setGameId(created.gameId);
      setSeat(0);
      setOut(shareBase() + "#" + created.fragment);
      setShareNote("");
    } catch {
      setError("Encryption unavailable. Use HTTPS.");
    } finally {
      setBusy(false);
    }
  }

  async function fireMailVolley() {
    if (aim.length === 0 || aim.length > maxShots) return;
    playTap();
    hapticTap();
    setBusy(true);
    setError("");
    try {
      // Resolve opponent's incoming volley against MY fleet first (commit-reveal)
      const incoming = pub.lastVolley;
      const incomingResults =
        incoming.length > 0
          ? resolveVolley(
              myFleet,
              pub.shotsBy[enemySeat].filter((c) => !incoming.includes(c)),
              incoming,
            )
          : [];
      const nextResultsFor: [ShotResult[], ShotResult[]] = [
        [...pub.resultsFor[0]],
        [...pub.resultsFor[1]],
      ];
      if (incomingResults.length) {
        nextResultsFor[enemySeat] = [
          ...nextResultsFor[enemySeat],
          ...incomingResults,
        ];
      }
      const nextShotsBy: [number[], number[]] = [
        [...pub.shotsBy[0]],
        [...pub.shotsBy[1]],
      ];
      nextShotsBy[seat] = [...nextShotsBy[seat], ...aim];

      const iLost = fleetDestroyed(myFleet, nextShotsBy[enemySeat]);
      const nextShipsLeft: [number, number] = [...pub.shipsLeft] as [
        number,
        number,
      ];
      nextShipsLeft[seat] = survivingShips(myFleet, nextShotsBy[enemySeat]);

      const nextPub: PublicSalvo = {
        phase: iLost ? "done" : "play",
        winner: iLost ? enemySeat : null,
        lastVolley: aim,
        lastResults: incomingResults,
        shotsBy: nextShotsBy,
        resultsFor: nextResultsFor,
        shipsLeft: nextShipsLeft,
      };
      const { fragment: nextFrag } = await advanceEnvelope<
        PublicSalvo,
        PrivateSalvo
      >(gameId, nextPub, { fleet: myFleet });
      setPub(nextPub);
      setAim([]);
      setOut(shareBase() + "#" + nextFrag);
      setShareNote("");
      if (iLost) {
        playWin();
        onDoneRef.current?.();
      }
    } catch {
      setError("Could not send volley. Check browser storage.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!botAiming) return;
    const timer = window.setTimeout(() => {
      const botFleet = localFleets[1];
      const humanFleet = localFleets[0];
      const botMaxShots = Math.max(1, survivingShips(botFleet, pub.shotsBy[0]));
      const volley = pickSalvoVolley(pub.shotsBy[1], pub.resultsFor[1], botMaxShots);
      if (volley.length === 0) return;

      playTap();
      const results = resolveVolley(humanFleet, pub.shotsBy[1], volley);
      const nextShotsBy: [number[], number[]] = [
        [...pub.shotsBy[0]],
        [...pub.shotsBy[1], ...volley],
      ];
      const nextResultsFor: [ShotResult[], ShotResult[]] = [
        [...pub.resultsFor[0]],
        [...pub.resultsFor[1], ...results],
      ];
      const humanLeft = survivingShips(humanFleet, nextShotsBy[1]);
      const botWon = humanLeft === 0;
      const nextShipsLeft: [number, number] = [humanLeft, pub.shipsLeft[1]];

      setPub({
        phase: botWon ? "done" : "play",
        winner: botWon ? 1 : null,
        lastVolley: volley,
        lastResults: results,
        shotsBy: nextShotsBy,
        resultsFor: nextResultsFor,
        shipsLeft: nextShipsLeft,
      });

      if (botWon) {
        playWin();
        onClearSaveRef.current?.();
        onDoneRef.current?.();
      } else {
        setLocalTurn(0);
        onSaveRef.current?.({
          mode: "solo",
          fleets: localFleets,
          shotsBy: nextShotsBy,
          turn: 0,
        });
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [botAiming, localFleets, pub]);

  function fireLocalVolley() {
    if (aim.length === 0 || aim.length > maxShots || botAiming) return;
    playTap();
    hapticTap();
    const targetSeat: 0 | 1 = isSolo ? 1 : enemySeat;
    const shooterSeat: 0 | 1 = isSolo ? 0 : localTurn;
    const enemyFleet = localFleets[targetSeat];
    const results = resolveVolley(enemyFleet, pub.shotsBy[shooterSeat], aim);
    const nextShotsBy: [number[], number[]] = [
      [...pub.shotsBy[0]],
      [...pub.shotsBy[1]],
    ];
    nextShotsBy[shooterSeat] = [...nextShotsBy[shooterSeat], ...aim];
    const nextResultsFor: [ShotResult[], ShotResult[]] = [
      [...pub.resultsFor[0]],
      [...pub.resultsFor[1]],
    ];
    nextResultsFor[shooterSeat] = [...nextResultsFor[shooterSeat], ...results];
    const enemyLeft = survivingShips(enemyFleet, nextShotsBy[shooterSeat]);
    const won = enemyLeft === 0;
    const nextShipsLeft: [number, number] = [...pub.shipsLeft] as [
      number,
      number,
    ];
    nextShipsLeft[targetSeat] = enemyLeft;
    setPub({
      phase: won ? "done" : "play",
      winner: won ? shooterSeat : null,
      lastVolley: aim,
      lastResults: results,
      shotsBy: nextShotsBy,
      resultsFor: nextResultsFor,
      shipsLeft: nextShipsLeft,
    });
    setAim([]);
    setMobileBoard("enemy");
    if (!isSolo) setLocalReady(false);
    if (won) {
      playWin();
      onClearSaveRef.current?.();
      onDoneRef.current?.();
    } else {
      setLocalTurn(targetSeat);
      onSaveRef.current?.({
        mode: isSolo ? "solo" : "local",
        fleets: localFleets,
        shotsBy: nextShotsBy,
        turn: targetSeat,
      });
    }
  }

  async function handleShare() {
    if (!out) return;
    playTap();
    hapticTap();
    const msg =
      pub.phase === "done"
        ? "Salvo Fleet · Match finished!"
        : `Salvo Fleet · Turn ${turn + 1}${pub.lastVolley.length ? ` · Fired ${pub.lastVolley.map(coords).join(", ")}` : ""}`;
    const res = await shareTurn("Salvo Fleet", msg, out);
    setShareNote(
      res === "copied"
        ? "Link copied"
        : res === "failed"
          ? "Copy the link above"
          : "",
    );
  }

  const hitsLastTurn = pub.lastResults.filter((r) => r.hit).length;
  const sunkLastTurn = pub.lastResults.filter((r) => r.sunk !== null).length;

  const modeLabel = isLive
    ? `Live · Player ${host ? 1 : 2}`
    : isMail
      ? `By message · P${seat + 1}`
      : isSolo
        ? "Solo · vs Bot"
        : "Pass & play";

  const p1Label = isSolo ? "You" : "P1";
  const p2Label = isSolo ? "Bot" : "P2";
  const p1Ships =
    isMail || isLive
      ? activeSeat === 0
        ? myShipsLeft
        : pub.shipsLeft[0]
      : survivingShips(localFleets[0], pub.shotsBy[1]);
  const p2Ships =
    isMail || isLive
      ? activeSeat === 1
        ? myShipsLeft
        : pub.shipsLeft[1]
      : survivingShips(localFleets[1], pub.shotsBy[0]);
  const p1Active =
    pub.phase !== "done" && (isLive ? liveTurn === 0 : localTurn === 0 && activeSeat === 0);
  const p2Active =
    pub.phase !== "done" && (isLive ? liveTurn === 1 : isSolo ? localTurn === 1 : activeSeat === 1);

  const statusNode = (
    <div className="salvo-scoreboard-pill" aria-label="Fleet ship counts">
      <span
        className={`salvo-pill-player${p1Active ? " active" : ""}`}
        aria-label={`${isSolo ? "You" : "Player 1"}: ${p1Ships} of 3 ships floating`}
      >
        <strong>{p1Label}</strong>
        <span className="salvo-pill-pips" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} className={i < p1Ships ? "on" : "off"}>
              {i < p1Ships ? "◆" : "◇"}
            </span>
          ))}
        </span>
      </span>
      <span className="salvo-pill-vs">vs</span>
      <span
        className={`salvo-pill-player${p2Active ? " active" : ""}`}
        aria-label={`${isSolo ? "Bot" : "Player 2"}: ${p2Ships} of 3 ships floating`}
      >
        <strong>{p2Label}</strong>
        <span className="salvo-pill-pips" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} className={i < p2Ships ? "on" : "off"}>
              {i < p2Ships ? "◆" : "◇"}
            </span>
          ))}
        </span>
      </span>
    </div>
  );

  const isDone = pub.phase === "done";
  const isMailSetup = isMail && !out && !fragment;
  const isLiveSetup = isLive && (!liveFleetLocked || !peerFleetLocked);
  const isLocalVeil = !isMail && !isLive && !isSolo && !localReady;
  const canSoloShuffle =
    isSolo && !isDone && pub.shotsBy[0].length === 0 && pub.shotsBy[1].length === 0;

  let actionBar: React.ReactNode;
  if (isDone) {
    actionBar = (
      <button
        id="again"
        type="button"
        className="cta-primary"
        onClick={handleNewGame}
      >
        Play again
      </button>
    );
  } else if (error && isMail && fragment) {
    actionBar = (
      <button type="button" className="cta-primary" onClick={handleNewGame}>
        New match
      </button>
    );
  } else if (isMailSetup) {
    actionBar = (
      <>
        <button type="button" className="alt" onClick={shuffleFleet}>
          Shuffle
        </button>
        <button
          type="button"
          className="cta-primary"
          disabled={busy}
          onClick={() => void startMailMatch()}
        >
          Lock fleet
        </button>
      </>
    );
  } else if (isLiveSetup) {
    actionBar = liveFleetLocked ? (
      <button type="button" className="cta-primary" disabled>
        Waiting for opponent…
      </button>
    ) : (
      <>
        <button type="button" className="alt" onClick={shuffleFleet}>
          Shuffle
        </button>
        <button
          type="button"
          className="cta-primary"
          onClick={lockLiveFleet}
        >
          Lock fleet
        </button>
      </>
    );
  } else if (isLocalVeil) {
    actionBar = (
      <button
        id="ready"
        type="button"
        className="cta-primary"
        onClick={() => {
          playTap();
          hapticTap();
          setLocalReady(true);
        }}
      >
        I’m Player {localTurn + 1} · ready
      </button>
    );
  } else if (out) {
    actionBar = (
      <button
        id="share"
        type="button"
        className="cta-primary"
        onClick={() => void handleShare()}
      >
        Share turn
      </button>
    );
  } else {
    actionBar = (
      <>
        {((isMail && turn === 0) || canSoloShuffle) && (
          <button type="button" className="alt" onClick={shuffleFleet}>
            Shuffle
          </button>
        )}
        <button
          type="button"
          className="cta-primary"
          disabled={
            busy ||
            botAiming ||
            aim.length === 0 ||
            (isLive && liveTurn !== activeSeat)
          }
          onClick={
            isMail
              ? () => void fireMailVolley()
              : isLive
                ? fireLiveVolley
                : fireLocalVolley
          }
        >
          {botAiming
            ? "Bot aiming…"
            : isLive && liveTurn !== activeSeat
              ? "Waiting for opponent…"
              : `Fire salvo (${aim.length})`}
        </button>
      </>
    );
  }

  return (
    <GameFrame
      className="salvo-frame"
      status={statusNode}
      modeLabel={modeLabel}
      menu={menu}
      actions={actionBar}
    >
      {inApp && (
        <div className="salvo-banner" role="alert">
          In-app browser detected. Open this link in Safari or Chrome so your
          match keys stay saved.
        </div>
      )}

      {error && (
        <p className="duel-error" role="alert">
          {error}
        </p>
      )}
      {needsSyncPass && (
        <form
          className="turn-card group-list"
          style={{ marginTop: 8, marginBottom: 12 }}
          onSubmit={(e) => {
            e.preventDefault();
            setUnlockAttempt(syncPassInput);
          }}
        >
          <label className="turn-field" htmlFor="salvoSyncPass">
            <span>Sync passphrase required</span>
            <input
              id="salvoSyncPass"
              type="password"
              placeholder="Enter sync passphrase"
              value={syncPassInput}
              onChange={(e) => setSyncPassInput(e.target.value)}
              autoComplete="off"
            />
          </label>
          <div className="turn-actions">
            <button type="submit" disabled={busy}>
              Unlock match
            </button>
          </div>
        </form>
      )}

      {isDone ? (
        <div className="salvo-result-card">
          <h3 id="salvoResult" role="status">
            {isSolo
              ? (pub.winner ?? 0) === 0
                ? "You win!"
                : "Bot wins!"
              : `Player ${(pub.winner ?? 0) + 1} wins!`}
          </h3>
          <p>
            Fleet destroyed. Final ships left: {p1Label} {pub.shipsLeft[0]} ·{" "}
            {p2Label} {pub.shipsLeft[1]}
          </p>
        </div>
      ) : isMailSetup ? (
        <div className="salvo-board-card">
          <div className="salvo-board-head">
            <h3 className="salvo-board-title">Your Fleet</h3>
            <span className="salvo-board-chip">
              Ships {SHIP_LENGTHS.join(" · ")}
            </span>
          </div>
          <div className="salvo-grid-wrap">
            <FleetGrid
              fleet={myFleet}
              disabled
              label="Your fleet preview"
            />
          </div>
        </div>
      ) : isLiveSetup ? (
        liveFleetLocked ? (
          <PrivacyVeil
            playerNumber={activeSeat + 1}
            title="Waiting for opponent’s fleet…"
            subtitle="Your ships are locked locally."
            hideButton
          />
        ) : (
          <div className="salvo-board-card">
            <div className="salvo-board-head">
              <h3 className="salvo-board-title">Your Fleet</h3>
              <span className="salvo-board-chip">
                Ships {SHIP_LENGTHS.join(" · ")}
              </span>
            </div>
            <div className="salvo-grid-wrap">
              <FleetGrid
                fleet={myFleet}
                disabled
                label="Your fleet preview"
              />
            </div>
          </div>
        )
      ) : isLocalVeil ? (
        <PrivacyVeil
          playerNumber={localTurn + 1}
          hideButton
          detail={
            pub.lastVolley.length > 0 ? (
              <p>
                Last salvo: {pub.lastVolley.map(coords).join(", ")} ·{" "}
                {hitsLastTurn} hit{hitsLastTurn === 1 ? "" : "s"}
                {sunkLastTurn ? ` · ${sunkLastTurn} sunk!` : ""}
              </p>
            ) : undefined
          }
        />
      ) : out ? (
        <div className="duel-share-box">
          <label htmlFor="out">Send this v2 turn link to your friend</label>
          <textarea
            id="out"
            readOnly
            rows={4}
            value={out}
            onFocus={(e) => e.target.select()}
          />
          {shareNote && (
            <small className="duel-share-note" role="status">
              {shareNote}
            </small>
          )}
        </div>
      ) : (
        <>
          {pub.lastResults.length > 0 && (
            <p className="salvo-turn-banner" role="status">
              Previous salvo: {hitsLastTurn} hit{hitsLastTurn === 1 ? "" : "s"}
              {sunkLastTurn ? ` · ${sunkLastTurn} sunk!` : ""}
            </p>
          )}

          <div
            className="salvo-board-tabs"
            role="tablist"
            aria-label="Board view"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobileBoard === "enemy"}
              className="salvo-board-tab"
              onClick={() => {
                playTap();
                hapticTap();
                setMobileBoard("enemy");
              }}
            >
              Enemy Waters ({aim.length}/{maxShots})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileBoard === "own"}
              className="salvo-board-tab"
              onClick={() => {
                playTap();
                hapticTap();
                setMobileBoard("own");
              }}
            >
              My Fleet ({myShipsLeft}/3)
            </button>
          </div>

          <div className="salvo-boards-dual">
            <div
              className={`salvo-board-card salvo-board-panel salvo-panel--enemy${mobileBoard === "enemy" ? " is-active" : ""}`}
            >
              <div className="salvo-board-head">
                <h3 className="salvo-board-title">Enemy Waters</h3>
                <span className="salvo-board-chip">
                  {aim.length}/{maxShots} shots
                </span>
              </div>
              <div className="salvo-grid-wrap">
                <FleetGrid
                  shots={myShots}
                  results={myResults}
                  selected={aim}
                  onToggle={toggleTarget}
                  disabled={botAiming || (isLive && liveTurn !== activeSeat)}
                  label="Enemy waters target grid"
                />
              </div>
            </div>

            <div
              className={`salvo-board-card salvo-board-panel salvo-panel--own${mobileBoard === "own" ? " is-active" : ""}`}
            >
              <div className="salvo-board-head">
                <h3 className="salvo-board-title">My Fleet</h3>
                <span className="salvo-board-chip">
                  {myShipsLeft}/3 floating
                </span>
              </div>
              <div className="salvo-grid-wrap">
                <FleetGrid
                  fleet={activeFleet}
                  shots={enemyShots}
                  disabled
                  label="Your fleet status"
                />
              </div>
            </div>
          </div>
        </>
      )}

      {isMail && gameId && (
        <details className="salvo-backup-details">
          <summary>Match key backup (for switching browsers)</summary>
          <p>
            Export your encrypted local key to move this match between Safari,
            Chrome, or another device.
          </p>
          <div className="salvo-backup">
            <input
              type="password"
              placeholder="Passphrase"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
            />
            <div className="row">
              <button
                type="button"
                className="alt"
                disabled={!passphrase}
                onClick={async () => {
                  try {
                    const code = await exportMatchBackup(gameId, passphrase);
                    setBackupText(code);
                    setBackupMsg("Backup created — save it safely.");
                  } catch {
                    setBackupMsg("Could not export backup.");
                  }
                }}
              >
                Export key
              </button>
              <button
                type="button"
                className="alt"
                disabled={!passphrase || !backupText}
                onClick={async () => {
                  try {
                    await importMatchBackup(backupText.trim(), passphrase);
                    setBackupMsg("Backup restored! Reopen the latest turn link.");
                  } catch {
                    setBackupMsg("Wrong passphrase or invalid backup.");
                  }
                }}
              >
                Import key
              </button>
            </div>
            <textarea
              rows={2}
              placeholder="Paste backup code here to import"
              value={backupText}
              onChange={(e) => setBackupText(e.target.value)}
            />
            {backupMsg && <small role="status">{backupMsg}</small>}
          </div>
        </details>
      )}
    </GameFrame>
  );
}
