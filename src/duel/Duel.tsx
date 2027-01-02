import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fresh, random, replay, seal, extend, type Log } from "./game";
import { pack, receive, unpack } from "./mail";
import {
  advanceEnvelope,
  createMatch,
  detectInAppBrowser,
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
import { pickDuelBid } from "./duelAi";
import "./duel.css";

export type DuelSaveData = {
  mode: "local" | "solo";
  log: Log;
  secrets: string[];
};

type Props = {
  mode: "local" | "mail" | "live" | "solo";
  vsAi?: boolean;
  host?: boolean;
  channel?: RTCDataChannel;
  transport?: LiveTransport;
  fragment?: string;
  saved?: DuelSaveData;
  onSave?: (data: DuelSaveData) => void;
  onClearSave?: () => void;
  onDone?: () => void;
};
type State = Awaited<ReturnType<typeof replay>>;
type Receipt = { log: Log; secret?: string };
const PREFIX = "ogs:tide:d1:";
const slot = (id: string) => PREFIX + id;
const url = (fragment: string) => shareBase() + "#" + fragment;
const TOTAL_PEARLS = 6;
const TIDE_STARS = [2, 3, 2];

function pruneReceipts(currentKey: string) {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX)) keys.push(k);
    }
    if (keys.length <= 24) return;
    for (const k of keys) {
      if (k === currentKey) continue;
      if (keys.length <= 24) break;
      try {
        const parsed = JSON.parse(localStorage.getItem(k) ?? "null") as Receipt | null;
        if (parsed?.log?.m && parsed.log.m.length >= 12) {
          localStorage.removeItem(k);
        }
      } catch {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // ignore storage quota/access errors
  }
}

export default function Duel({
  mode,
  vsAi,
  host,
  channel,
  transport,
  fragment,
  saved,
  onSave,
  onClearSave,
  onDone,
}: Props) {
  const isSolo = mode === "solo" || Boolean(vsAi) || saved?.mode === "solo",
    local = mode === "local" && !isSolo,
    mail = mode === "mail",
    live = mode === "live",
    legacyMail = mail && Boolean(fragment?.startsWith("d1.")),
    v2Mail = mail && !legacyMail;
  const inApp = v2Mail && detectInAppBrowser();
  const [state, setState] = useState<State>(),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [gameId, setGameId] = useState(""),
    [needsPass, setNeedsPass] = useState(false),
    [passInput, setPassInput] = useState(""),
    [unlockAttempt, setUnlockAttempt] = useState<string | undefined>(undefined);
  const [key, setKey] = useState(() => (legacyMail && !fragment ? random(32) : "")),
    [out, setOut] = useState(""),
    [shareStatus, setShareStatus] = useState("");
  const secrets = useRef<string[]>(saved?.secrets ? [...saved.secrets] : []),
    active = useRef(false),
    current = useRef<State | undefined>(undefined),
    onDoneRef = useRef(onDone),
    onSaveRef = useRef(onSave),
    onClearSaveRef = useRef(onClearSave);

  onDoneRef.current = onDone;
  onSaveRef.current = onSave;
  onClearSaveRef.current = onClearSave;

  const update = useCallback(
    (next: State) => {
      const wasDone = Boolean(current.current?.done);
      current.current = next;
      setState(next);
      setReady(false);
      if (next.done) {
        if (local || isSolo) onClearSaveRef.current?.();
        if (!wasDone) playWin();
        onDoneRef.current?.();
      } else if ((local || isSolo) && next.log.m.length > 0) {
        onSaveRef.current?.({
          mode: isSolo ? "solo" : "local",
          log: next.log,
          secrets: [...secrets.current],
        });
      }
    },
    [local, isSolo],
  );

  const resetLiveState = useCallback(() => {
    secrets.current = [];
    current.current = undefined;
    setOut("");
    setShareStatus("");
    setError("");
    setReady(false);
    if (host) {
      void replay(fresh()).then(update);
    } else {
      setState(undefined);
    }
  }, [host, update]);

  useEffect(() => {
    active.current = true;
    let cancelled = false,
      receiving = false,
      failed = false;
    if (v2Mail && fragment) {
      setBusy(true);
      setNeedsPass(false);
      openEnvelope<{ log: Log }, { secret?: string }>(fragment, unlockAttempt)
        .then(async (opened) => {
          const replayed = await replay(opened.publicState.log);
          if (cancelled) return;
          setError("");
          setGameId(opened.gameId);
          if (opened.privateState?.secret) {
            secrets.current[opened.seat] = opened.privateState.secret;
          }
          update(replayed);
        })
        .catch((err) => {
          if (!cancelled) {
            if (err instanceof PassphraseRequiredError) {
              setNeedsPass(true);
            }
            setError(
              err instanceof Error
                ? err.message
                : "Cannot open this turn. Check the link and browser.",
            );
          }
        })
        .finally(() => {
          if (!cancelled) setBusy(false);
        });
    } else if (!fragment && (!live || host)) {
      const initialLog = saved?.log ?? fresh();
      replay(initialLog)
        .then((s) => {
          if (!cancelled) {
            setError("");
            update(s);
          }
        })
        .catch(() => {
          if (cancelled) return;
          secrets.current = [];
          onClearSaveRef.current?.();
          if (saved?.log) {
            replay(fresh())
              .then((s) => {
                if (!cancelled) update(s);
              })
              .catch(() => {
                if (!cancelled) {
                  setError("Could not initialize Tide Vault. Start a new game.");
                }
              })
              .finally(() => {
                if (!cancelled) setBusy(false);
              });
          } else {
            setError("Could not initialize Tide Vault. Start a new game.");
            setBusy(false);
          }
        });
    }
    let unsubTransport: (() => void) | undefined;
    if (live && transport) {
      unsubTransport = transport.onMessage(async (data) => {
        try {
          if (receiving || typeof data !== "string" || data.length > 1200)
            throw Error();
          receiving = true;
          const raw = JSON.parse(data);
          if (raw && typeof raw === "object" && raw.type === "duel-reset") {
            if (!cancelled && !failed) resetLiveState();
            return;
          }
          const prev = current.current?.log;
          if (!prev && host) throw Error();
          const next = await extend(
            prev ?? { id: raw.id, m: [] },
            raw,
            host ? 1 : 0,
          );
          if (!cancelled && !failed) update(next);
        } catch {
          failed = true;
          if (!cancelled)
            setError("Unexpected move. Leave this table and start again.");
        } finally {
          receiving = false;
        }
      });
    } else if (live && channel)
      channel.onmessage = async ({ data }) => {
        try {
          if (receiving || typeof data !== "string" || data.length > 1200)
            throw Error();
          receiving = true;
          const raw = JSON.parse(data);
          if (raw && typeof raw === "object" && raw.type === "duel-reset") {
            if (!cancelled && !failed) resetLiveState();
            return;
          }
          const prev = current.current?.log;
          if (!prev && host) throw Error();
          const next = await extend(
            prev ?? { id: raw.id, m: [] },
            raw,
            host ? 1 : 0,
          );
          if (!cancelled && !failed) update(next);
        } catch {
          failed = true;
          if (!cancelled)
            setError("Unexpected move. Leave this table and start again.");
        } finally {
          receiving = false;
        }
      };
    return () => {
      active.current = false;
      cancelled = true;
      unsubTransport?.();
      if (channel) channel.onmessage = null;
    };
  }, [live, channel, transport, host, fragment, v2Mail, update, resetLiveState, unlockAttempt]);
  async function unlock() {
    setBusy(true);
    setError("");
    try {
      const incoming = await unpack(fragment!, key);
      const saved: Receipt | null = JSON.parse(
        localStorage.getItem(slot(incoming.log.id)) ?? "null",
      );
      const action = await receive(incoming.log, saved?.log ?? null);
      if (saved && action === "resend") {
        update(await replay(saved.log));
        setOut(url(await pack(saved.log, key)));
      } else {
        if (incoming.phase >= 2) {
          if (!saved?.secret) throw Error();
          secrets.current[incoming.player] = saved.secret;
        }
        update(incoming);
      }
    } catch {
      setError(
        "Cannot open this turn. Check the key, latest link and original browser. Missing private bids cannot be recovered.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function act(bid?: number) {
    if (!state || busy || out || state.done) return;
    setBusy(true);
    setError("");
    const { player, log } = state;
    try {
      let next: Log, secret: string | undefined;
      if (bid !== undefined) {
        const locked = await seal(log, bid);
        next = locked.next;
        secret = locked.secret;
      } else
        next = {
          id: log.id,
          m: log.m.concat(
            local || isSolo ? secrets.current : [secrets.current[player]],
          ),
        };
      const checked = await replay(next);
      if (v2Mail) {
        const nextSecret = secret ?? secrets.current[player];
        if (!gameId) {
          const created = await createMatch<{ log: Log }, { secret?: string }>(
            "duel",
            { log: next },
            { secret: nextSecret },
          );
          if (!active.current) return;
          setGameId(created.gameId);
          setOut(url(created.fragment));
        } else {
          const { fragment: nextFrag } = await advanceEnvelope<
            { log: Log },
            { secret?: string }
          >(gameId, { log: next }, { secret: nextSecret });
          if (!active.current) return;
          setOut(url(nextFrag));
        }
        setShareStatus("");
      } else if (legacyMail) {
        const message = await pack(next, key);
        if (!active.current) return;
        const name = slot(log.id),
          saved: Receipt | null = JSON.parse(
            localStorage.getItem(name) ?? "null",
          );
        if (!log.m.length) {
          if (fragment || saved) throw Error();
        } else if ((await receive(log, saved?.log ?? null)) !== "play")
          throw Error();
        if (!active.current) return;
        localStorage.setItem(name, JSON.stringify({ log: next, secret }));
        pruneReceipts(name);
        setOut(url(message));
        setShareStatus("");
      }
      if (live) {
        if (transport) {
          await transport.send(JSON.stringify(next));
        } else {
          if (channel?.readyState !== "open") throw Error();
          channel.send(JSON.stringify(next));
        }
      }
      if (secret) secrets.current[player] = secret;
      else secrets.current = [];
      update(checked);
    } catch {
      setError(
        mail
          ? "Cannot send. Check browser storage and reopen the latest turn."
          : "Cannot verify or send this move. Restart from the shelf.",
      );
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!isSolo || !state || state.done || state.phase >= 2 || state.player !== 1) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const bid = pickDuelBid(state);
          const locked = await seal(state.log, bid);
          if (cancelled || !active.current) return;
          secrets.current[1] = locked.secret;
          const checked = await replay(locked.next);
          if (cancelled || !active.current) return;
          update(checked);
        } catch {
          if (!cancelled) {
            setError("Bot could not lock its bid. Start a new game.");
          }
        }
      })();
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isSolo, state, update]);

  const handleNewGame = useCallback(async () => {
    playTap();
    hapticTap();
    if (live) {
      resetLiveState();
      try {
        const msg = JSON.stringify({ type: "duel-reset" });
        if (transport) {
          await transport.send(msg);
        } else if (channel?.readyState === "open") {
          channel.send(msg);
        }
      } catch {
        // ignore transport send errors on reset
      }
      return;
    }
    secrets.current = [];
    onClearSaveRef.current?.();
    setOut("");
    setShareStatus("");
    setError("");
    setGameId("");
    setReady(false);
    if (legacyMail) {
      setKey(random(32));
    }
    if (fragment) {
      try {
        history.replaceState(null, "", location.pathname);
      } catch {
        // ignore history errors
      }
    }
    update(await replay(fresh()));
  }, [live, resetLiveState, transport, channel, legacyMail, fragment, update]);

  const menu = useMemo<GameMenuConfig>(
    () => ({
      title: "Tide Vault",
      printable: true,
      rulesText: v2Mail
        ? "Six pearls each. Secretly bid 0–4 per tide. Both pay; high bid takes the stars (2, 3, 2). Ties carry forward; the last tie washes away. Send each new encrypted link back and forth in the same browser."
        : mail
          ? "Six pearls each. Secretly bid 0–4 per tide. Both pay; high bid takes the stars (2, 3, 2). Ties carry forward; the last tie washes away. Share the key once separately and keep the same browser."
          : "Six pearls each. Secretly bid 0–4 per tide. Both pay; high bid takes the stars (2, 3, 2). Ties carry forward; the last tie washes away. Most stars wins, equal scores draw.",
      onNewGame: () => void handleNewGame(),
    }),
    [v2Mail, mail, handleNewGame],
  );

  const waiting = live && state?.player !== (host ? 0 : 1);
  const botThinking = isSolo && Boolean(state && !state.done && state.phase < 2 && state.player === 1);
  const pLabel = (i: number) => (isSolo ? (i === 0 ? "You" : "Bot") : `P${i + 1}`);
  const modeLabel = isSolo
    ? "Solo · vs Bot"
    : local
      ? "Pass & play"
      : live
        ? `Live · P${host ? 1 : 2}`
        : v2Mail
          ? "By message · v2"
          : "By message";

  const handleShare = async () => {
    if (!out || !state) return;
    playTap();
    hapticTap();
    const msg = state.done
      ? "Tide Vault · Final result"
      : `Tide Vault · Tide ${state.rounds.length + 1} · Your turn`;
    const res = await shareTurn("Tide Vault", msg, out);
    setShareStatus(
      res === "copied"
        ? "Link copied"
        : res === "failed"
          ? "Select and copy the link above"
          : "",
    );
  };

  const statusNode = state ? (
    <div className="duel-scoreboard-pill" aria-label="Scores and pearls">
      {state.scores.map((score, i) => {
        const isActive = !state.done && !waiting && state.player === i;
        const coins = state.coins[i];
        return (
          <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            {i > 0 && <span className="duel-pill-vs">vs</span>}
            <span
              className={`duel-pill-player${isActive ? " active" : ""}`}
              aria-label={`${isSolo ? (i === 0 ? "You" : "Bot") : `Player ${i + 1}`}: ${score} stars, ${coins} of ${TOTAL_PEARLS} pearls`}
            >
              <strong>{pLabel(i)}</strong>
              <span>{score}★</span>
              <span className="duel-pill-pearls" aria-hidden="true">
                {coins}●
              </span>
            </span>
          </span>
        );
      })}
    </div>
  ) : (
    <span className="game-status-pill">
      {live ? "Waiting for Player 1" : "Sealed bids"}
    </span>
  );

  const tidesStrip = state ? (
    <div className="duel-tides-strip" aria-label="Tide progress">
      {TIDE_STARS.map((base, i) => {
        const round = state.rounds[i];
        const isCurrent = !state.done && state.rounds.length === i;
        const label = round
          ? round.a === round.b
            ? `Tie (${round.a}/${round.b})`
            : `${pLabel(round.a > round.b ? 0 : 1)} +${round.pot}★`
          : isCurrent
            ? `Pot ${state.pot}★`
            : `${base}★`;
        return (
          <div
            key={i}
            className={`duel-tide-chip${round ? " done" : isCurrent ? " current" : ""}`}
          >
            <b>T{i + 1}</b>
            <span>{label}</span>
          </div>
        );
      })}
    </div>
  ) : null;

  let actionBar: React.ReactNode;
  if (legacyMail && fragment && !state) {
    actionBar = (
      <button
        id="unlock"
        type="button"
        className="cta-primary"
        disabled={busy}
        onClick={() => {
          playTap();
          hapticTap();
          void unlock();
        }}
      >
        Open turn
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
        {state?.done ? "Share result" : "Share turn"}
      </button>
    );
  } else if (state?.done) {
    actionBar = (
      <button
        id="again"
        type="button"
        className="cta-primary"
        onClick={() => void handleNewGame()}
      >
        Play again
      </button>
    );
  } else if (error) {
    actionBar = (
      <button
        type="button"
        className="cta-primary"
        onClick={() => void handleNewGame()}
      >
        {live ? "Reset table" : "New game"}
      </button>
    );
  } else if (live && !state && !host) {
    actionBar = (
      <button type="button" className="cta-primary" disabled>
        Waiting for Player 1…
      </button>
    );
  } else if (v2Mail && fragment && !state) {
    actionBar = (
      <button type="button" className="cta-primary" disabled>
        Opening turn…
      </button>
    );
  } else if (state && waiting) {
    actionBar = (
      <button type="button" className="cta-primary" disabled>
        Waiting for Player {state.player + 1}…
      </button>
    );
  } else if (botThinking) {
    actionBar = (
      <button type="button" className="cta-primary" disabled>
        Bot is locking a bid…
      </button>
    );
  } else if (state && state.phase >= 2) {
    actionBar = (
      <button
        id={local || isSolo ? "both" : "reveal"}
        type="button"
        className="cta-primary"
        disabled={busy}
        onClick={() => {
          playTap();
          hapticTap();
          void act();
        }}
      >
        {isSolo
          ? "Open bids"
          : local
            ? "Both ready · open bids"
            : `Reveal locked bid (P${state.player + 1})`}
      </button>
    );
  } else if (state && local && !ready) {
    actionBar = (
      <button
        id="ready"
        type="button"
        className="cta-primary"
        onClick={() => {
          playTap();
          hapticTap();
          setReady(true);
        }}
      >
        I’m Player {state.player + 1} · ready
      </button>
    );
  } else if (state) {
    const maxBid = Math.min(4, state.coins[state.player]);
    actionBar = (
      <>
        <span className="duel-action-hint">
          Tap a bid card (0–{maxBid}) to lock
        </span>
        <button
          type="button"
          className="alt"
          disabled={busy}
          onClick={() => void handleNewGame()}
        >
          New game
        </button>
      </>
    );
  } else {
    actionBar = (
      <button type="button" className="cta-primary" disabled>
        Preparing table…
      </button>
    );
  }

  return (
    <GameFrame
      className="duel-frame"
      status={statusNode}
      statusExtra={tidesStrip}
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

      {legacyMail && (
        <div className="duel-mail-box">
          <label htmlFor="key">
            Shared key
            <input
              id="key"
              type={fragment && !state ? "password" : "text"}
              autoComplete="off"
              spellCheck={false}
              value={key}
              readOnly={!fragment || !!state}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setKey(e.target.value.trim())}
            />
          </label>
        </div>
      )}
      {error && (
        <p className="duel-error" role="alert">
          {error}
        </p>
      )}
      {needsPass && (
        <form
          className="turn-card group-list"
          style={{ marginTop: 8, marginBottom: 12 }}
          onSubmit={(e) => {
            e.preventDefault();
            setUnlockAttempt(passInput);
          }}
        >
          <label className="turn-field" htmlFor="duelSyncPass">
            <span>Sync passphrase required</span>
            <input
              id="duelSyncPass"
              type="password"
              placeholder="Enter sync passphrase"
              value={passInput}
              onChange={(e) => setPassInput(e.target.value)}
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

      {live && !state && !host && (
        <div className="duel-stage-card">
          <span className="duel-stage-seal" aria-hidden="true">
            ◆
          </span>
          <h3 className="duel-stage-title">Waiting for Player 1</h3>
          <p className="duel-stage-sub" role="status">
            Player 1 is locking the opening bid…
          </p>
        </div>
      )}

      {v2Mail && fragment && !state && !error && (
        <div className="duel-stage-card">
          <span className="duel-stage-seal" aria-hidden="true">
            ◆
          </span>
          <h3 className="duel-stage-title">Opening turn…</h3>
          <p className="duel-stage-sub" role="status">
            Decrypting your Tide Vault envelope.
          </p>
        </div>
      )}

      {state && (
        <>
          {state.done ? (
            <div className="duel-result-card">
              <span className="duel-stage-seal" aria-hidden="true">
                ★
              </span>
              <h3 id="duelResult" role="status">
                {state.scores[0] === state.scores[1]
                  ? "Draw"
                  : isSolo
                    ? state.scores[0] > state.scores[1]
                      ? "You win!"
                      : "Bot wins!"
                    : `Player ${state.scores[0] > state.scores[1] ? 1 : 2} wins!`}
              </h3>
              <div className="duel-result-summary">
                <span>
                  {pLabel(0)}: <strong>{state.scores[0]} ★</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {pLabel(1)}: <strong>{state.scores[1]} ★</strong>
                </span>
              </div>
              <div className="duel-result-tides">
                {state.rounds.map((r, i) => (
                  <div key={i} className="duel-result-tide">
                    <span>Tide {i + 1}</span>
                    <strong>
                      {r.a} vs {r.b}
                    </strong>
                    <span>
                      {r.a === r.b
                        ? "Tie"
                        : `${pLabel(r.a > r.b ? 0 : 1)} +${r.pot}★`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            !out &&
            !error &&
            (waiting ? (
              <div className="duel-stage-card">
                <span className="duel-stage-seal" aria-hidden="true">
                  ◆
                </span>
                <h3 className="duel-stage-title">
                  Tide {state.rounds.length + 1} of 3
                </h3>
                <p className="duel-stage-sub" role="status">
                  Waiting for Player {state.player + 1} to{" "}
                  {state.phase < 2 ? "lock a bid" : "reveal"}…
                </p>
              </div>
            ) : botThinking ? (
              <div className="duel-stage-card">
                <span className="duel-stage-seal" aria-hidden="true">
                  ◆
                </span>
                <h3 className="duel-stage-title">
                  Tide {state.rounds.length + 1} of 3
                </h3>
                <p className="duel-stage-sub" role="status">
                  Bot is locking its secret bid…
                </p>
              </div>
            ) : state.phase >= 2 ? (
              <div className="duel-stage-card">
                <span className="duel-stage-seal" aria-hidden="true">
                  ◆
                </span>
                <h3 className="duel-stage-title">
                  Tide {state.rounds.length + 1} · {state.pot} ★ at stake
                </h3>
                <div className="duel-locked-pair">
                  <span className="duel-locked-badge">◆ {pLabel(0)} sealed</span>
                  <span className="duel-locked-badge">◆ {pLabel(1)} sealed</span>
                </div>
                <p className="duel-stage-sub">
                  {local || isSolo
                    ? "Both bids are locked. Open them together to award the stars."
                    : `Player ${state.player + 1}, tap below to reveal your locked bid.`}
                </p>
              </div>
            ) : local && !ready ? (
              <PrivacyVeil playerNumber={state.player + 1} hideButton />
            ) : (
              <div className="duel-bid-panel">
                <div className="duel-bid-head">
                  <div>
                    <div className="duel-bid-kicker">
                      Tide {state.rounds.length + 1} of 3
                    </div>
                    <h3 className="duel-bid-title">
                      {isSolo ? "Your turn" : `Player ${state.player + 1}`} · Lock bid
                    </h3>
                  </div>
                  <span className="duel-pot-pill">{state.pot} ★</span>
                </div>

                <div
                  className="duel-pearl-bank"
                  aria-label={`${state.coins[state.player]} of ${TOTAL_PEARLS} pearls remaining`}
                >
                  <span>Pearls left</span>
                  <span className="duel-pearl-dots" aria-hidden="true">
                    {Array.from({ length: TOTAL_PEARLS }, (_, j) => (
                      <span
                        key={j}
                        className={
                          j < state.coins[state.player] ? "on" : "off"
                        }
                      >
                        {j < state.coins[state.player] ? "●" : "○"}
                      </span>
                    ))}
                  </span>
                </div>

                <div className="duel-bids" role="group" aria-label="Choose bid">
                  {Array.from(
                    { length: 1 + Math.min(4, state.coins[state.player]) },
                    (_, n) => (
                      <button
                        key={n}
                        id={"bid" + n}
                        type="button"
                        className="duel-bid-card"
                        disabled={busy}
                        onClick={() => {
                          playTap();
                          hapticTap();
                          void act(n);
                        }}
                      >
                        <span className="duel-bid-num">{n}</span>
                        <span className="duel-bid-dots" aria-hidden="true">
                          {n === 0 ? "–" : "●".repeat(n)}
                        </span>
                      </button>
                    ),
                  )}
                </div>

                <p className="duel-bid-hint">
                  Both players pay their bid. High bid wins {state.pot}★.
                </p>
              </div>
            ))
          )}

          {out && (
            <div className="duel-share-box">
              <label htmlFor="out">
                Send {state.done ? "the result" : "this turn"} to Player{" "}
                {state.player + 1}
              </label>
              <textarea
                id="out"
                value={out}
                readOnly
                rows={3}
                onFocus={(e) => e.target.select()}
              />
              {shareStatus && (
                <small className="duel-share-note" role="status">
                  {shareStatus}
                </small>
              )}
            </div>
          )}
        </>
      )}
    </GameFrame>
  );
}
