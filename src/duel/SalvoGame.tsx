import { useEffect, useState } from "react";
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
import { playTap, playWin } from "../shell/sound";
import { PrivacyVeil } from "../components/PrivacyVeil";
import type { LiveTransport } from "../transport/types";

type Props = {
  mode: "local" | "mail" | "live";
  host?: boolean;
  transport?: LiveTransport;
  fragment?: string;
  onDone?: () => void;
};

type LiveSalvoMsg =
  | { type: "salvo-ready" }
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
            disabled={disabled || (!onToggle && !isShip) || (Boolean(onToggle) && (isShot || res !== undefined))}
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

export default function Salvo({ mode, host, transport, fragment, onDone }: Props) {
  const isMail = mode === "mail";
  const isLive = mode === "live";
  const inApp = isMail && detectInAppBrowser();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [gameId, setGameId] = useState("");
  const [seat, setSeat] = useState<0 | 1>(isLive ? (host ? 0 : 1) : 0);
  const [turn, setTurn] = useState(0);
  const [pub, setPub] = useState<PublicSalvo>(emptyPublic);
  const [myFleet, setMyFleet] = useState<Fleet>(() => autoPlaceFleet());
  const [aim, setAim] = useState<number[]>([]);
  const [out, setOut] = useState("");
  const [shareNote, setShareNote] = useState("");

  // Live P2P / BLE state
  const [liveFleetLocked, setLiveFleetLocked] = useState(false);
  const [peerFleetLocked, setPeerFleetLocked] = useState(false);
  const [liveTurn, setLiveTurn] = useState<0 | 1>(0);

  // Local pass & play state
  const [localFleets, setLocalFleets] = useState<[Fleet, Fleet]>(() => [
    autoPlaceFleet(),
    autoPlaceFleet(),
  ]);
  const [localReady, setLocalReady] = useState(false);
  const [localTurn, setLocalTurn] = useState<0 | 1>(0);

  // Backup/restore state for in-app browser recovery
  const [passphrase, setPassphrase] = useState("");
  const [backupText, setBackupText] = useState("");
  const [backupMsg, setBackupMsg] = useState("");
  const [needsSyncPass, setNeedsSyncPass] = useState(false);
  const [syncPassInput, setSyncPassInput] = useState("");
  const [unlockAttempt, setUnlockAttempt] = useState<string | undefined>(
    undefined,
  );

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
        if (opened.publicState.phase === "done") onDone?.();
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

  const activeSeat = isMail || isLive ? seat : localTurn;
  const enemySeat: 0 | 1 = activeSeat === 0 ? 1 : 0;
  const activeFleet = isMail || isLive ? myFleet : localFleets[activeSeat];
  const myShots = pub.shotsBy[activeSeat];
  const myResults = pub.resultsFor[activeSeat];
  const enemyShots = pub.shotsBy[enemySeat];
  const myShipsLeft = survivingShips(activeFleet, enemyShots);
  const maxShots = Math.max(1, myShipsLeft);

  useEffect(() => {
    if (!isLive || !transport) return;
    const unsub = transport.onMessage((payload) => {
      if (!payload || typeof payload !== "object") return;
      const msg = payload as LiveSalvoMsg;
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
          const nextShips: [number, number] = [...prev.shipsLeft] as [number, number];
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
          onDone?.();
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
          const nextShips: [number, number] = [...prev.shipsLeft] as [number, number];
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
          onDone?.();
        } else {
          setLiveTurn(enemySeat);
        }
      }
    });
    return unsub;
  }, [isLive, transport, myFleet, pub, activeSeat, enemySeat, onDone]);

  function lockLiveFleet() {
    if (!transport || !validFleet(myFleet)) return;
    playTap();
    setLiveFleetLocked(true);
    void transport.send({ type: "salvo-ready" } satisfies LiveSalvoMsg);
  }

  function fireLiveVolley() {
    if (!transport || aim.length === 0 || aim.length > maxShots) return;
    playTap();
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
    void transport.send({ type: "salvo-volley", cells: volley } satisfies LiveSalvoMsg);
  }

  function toggleTarget(cell: number) {
    setAim((prev) => {
      if (prev.includes(cell)) return prev.filter((c) => c !== cell);
      if (prev.length >= maxShots) return prev;
      return [...prev, cell];
    });
  }

  async function startMailMatch() {
    if (!validFleet(myFleet)) return setError("Place all 3 ships first.");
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
      if (iLost) onDone?.();
    } catch {
      setError("Could not send volley. Check browser storage.");
    } finally {
      setBusy(false);
    }
  }

  function fireLocalVolley() {
    if (aim.length === 0 || aim.length > maxShots) return;
    const enemyFleet = localFleets[enemySeat];
    const results = resolveVolley(enemyFleet, pub.shotsBy[localTurn], aim);
    const nextShotsBy: [number[], number[]] = [
      [...pub.shotsBy[0]],
      [...pub.shotsBy[1]],
    ];
    nextShotsBy[localTurn] = [...nextShotsBy[localTurn], ...aim];
    const nextResultsFor: [ShotResult[], ShotResult[]] = [
      [...pub.resultsFor[0]],
      [...pub.resultsFor[1]],
    ];
    nextResultsFor[localTurn] = [...nextResultsFor[localTurn], ...results];
    const enemyLeft = survivingShips(enemyFleet, nextShotsBy[localTurn]);
    const won = enemyLeft === 0;
    const nextShipsLeft: [number, number] = [...pub.shipsLeft] as [
      number,
      number,
    ];
    nextShipsLeft[enemySeat] = enemyLeft;
    setPub({
      phase: won ? "done" : "play",
      winner: won ? localTurn : null,
      lastVolley: aim,
      lastResults: results,
      shotsBy: nextShotsBy,
      resultsFor: nextResultsFor,
      shipsLeft: nextShipsLeft,
    });
    setAim([]);
    setLocalReady(false);
    if (won) onDone?.();
    else setLocalTurn(enemySeat);
  }

  const hitsLastTurn = pub.lastResults.filter((r) => r.hit).length;
  const sunkLastTurn = pub.lastResults.filter((r) => r.sunk !== null).length;

  return (
    <div className="play salvo-play">
      <small>
        {isMail
          ? `By message · v2 encrypted · P${seat + 1}`
          : "Pass & play · Two players"}
      </small>
      <h2>Salvo Fleet</h2>
      <details className="rules-disclosure">
        <summary>How to play</summary>
        <p>
          Hide 3 ships (sizes {SHIP_LENGTHS.join(", ")}) on your 6×6 grid. Each
          turn fire 1 shot per surviving ship. By message uses zero-setup ECDH +
          ECDSA v2 links — no manual key sharing required.
        </p>
      </details>

      {inApp && (
        <div className="salvo-banner" role="alert">
          In-app browser detected. Open this link in Safari or Chrome so your
          match keys stay saved.
        </div>
      )}

      {error && <p role="alert">{error}</p>}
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

      {pub.phase === "done" ? (
        <div className="duel-result-card">
          <h3 id="salvoResult" role="status">
            Player {(pub.winner ?? 0) + 1} wins!
          </h3>
          <p>
            Fleet destroyed. Final ships left: P1 {pub.shipsLeft[0]} · P2{" "}
            {pub.shipsLeft[1]}
          </p>
          {!isMail && (
            <button
              type="button"
              onClick={() => {
                setLocalFleets([autoPlaceFleet(), autoPlaceFleet()]);
                setPub(emptyPublic());
                setLocalTurn(0);
                setLocalReady(false);
                setAim([]);
              }}
            >
              Play again
            </button>
          )}
        </div>
      ) : isMail && !out && !fragment ? (
        <>
          <p>Your fleet (tap Shuffle to rearrange):</p>
          <FleetGrid
            fleet={myFleet}
            disabled
            label="Your fleet preview"
          />
          <div className="row" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="alt"
              onClick={() => setMyFleet(autoPlaceFleet())}
            >
              Shuffle fleet
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={startMailMatch}
            >
              Lock fleet &amp; create link
            </button>
          </div>
        </>
      ) : isLive && (!liveFleetLocked || !peerFleetLocked) ? (
        liveFleetLocked ? (
          <div className="privacy-veil">
            <span aria-hidden="true" className="privacy-veil-seal">
              ◇
            </span>
            <p role="status" className="privacy-veil-title">
              Waiting for opponent’s fleet…
            </p>
            <p className="privacy-veil-sub">Your ships are locked locally.</p>
          </div>
        ) : (
          <>
            <p>Your fleet (tap Shuffle to rearrange):</p>
            <FleetGrid fleet={myFleet} disabled label="Your fleet preview" />
            <div className="row" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="alt"
                onClick={() => setMyFleet(autoPlaceFleet())}
              >
                Shuffle fleet
              </button>
              <button type="button" onClick={lockLiveFleet}>
                Lock fleet
              </button>
            </div>
          </>
        )
      ) : !isMail && !isLive && !localReady ? (
        <PrivacyVeil
          playerNumber={localTurn + 1}
          detail={
            pub.lastVolley.length > 0 ? (
              <p>
                Last salvo: {pub.lastVolley.map(coords).join(", ")} ·{" "}
                {hitsLastTurn} hit{hitsLastTurn === 1 ? "" : "s"}
                {sunkLastTurn ? ` · ${sunkLastTurn} sunk!` : ""}
              </p>
            ) : undefined
          }
          onReady={() => setLocalReady(true)}
        />
      ) : out ? (
        <div className="duel-share-box">
          <label htmlFor="out">Send this v2 turn link to your friend</label>
          <textarea
            id="out"
            readOnly
            rows={4}
            value={out}
            style={{ width: "100%", boxSizing: "border-box" }}
            onFocus={(e) => e.target.select()}
          />
          <div className="row">
            <button
              type="button"
              className="alt"
              onClick={async () => {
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
              }}
            >
              Share / Copy link
            </button>
            {shareNote && <small role="status">{shareNote}</small>}
          </div>
        </div>
      ) : (
        <>
          <div className="duel-scores">
            <div className={`duel-score-card${activeSeat === 0 ? " active" : ""}`}>
              <strong>P1</strong>
              <span className="duel-stars">
                {activeSeat === 0 ? myShipsLeft : pub.shipsLeft[0]} ships
              </span>
            </div>
            <div className={`duel-score-card${activeSeat === 1 ? " active" : ""}`}>
              <strong>P2</strong>
              <span className="duel-stars">
                {activeSeat === 1 ? myShipsLeft : pub.shipsLeft[1]} ships
              </span>
            </div>
          </div>

          {pub.lastResults.length > 0 && (
            <p role="status">
              Previous salvo: {hitsLastTurn} hit{hitsLastTurn === 1 ? "" : "s"}
              {sunkLastTurn ? ` · ${sunkLastTurn} sunk!` : ""}
            </p>
          )}

          <h3>
            Target enemy waters ({aim.length}/{maxShots} shots)
          </h3>
          <FleetGrid
            shots={myShots}
            results={myResults}
            selected={aim}
            onToggle={toggleTarget}
            label="Enemy waters target grid"
          />

          <div className="row" style={{ marginTop: 12 }}>
            {isMail && turn === 0 && (
              <button
                type="button"
                className="alt"
                onClick={() => setMyFleet(autoPlaceFleet())}
              >
                Shuffle my fleet
              </button>
            )}
            <button
              type="button"
              disabled={busy || aim.length === 0 || (isLive && liveTurn !== activeSeat)}
              onClick={
                isMail
                  ? fireMailVolley
                  : isLive
                    ? fireLiveVolley
                    : fireLocalVolley
              }
            >
              {isLive && liveTurn !== activeSeat
                ? "Waiting for opponent…"
                : `Fire salvo (${aim.length})`}
            </button>
          </div>

          <details className="rules-disclosure" style={{ marginTop: 12 }}>
            <summary>My fleet ({myShipsLeft}/3 floating)</summary>
            <FleetGrid
              fleet={activeFleet}
              shots={enemyShots}
              disabled
              label="Your fleet status"
            />
          </details>
        </>
      )}

      {isMail && gameId && (
        <details className="rules-disclosure" style={{ marginTop: 10 }}>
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
    </div>
  );
}
