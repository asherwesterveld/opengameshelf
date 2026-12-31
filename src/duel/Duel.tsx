import { useEffect, useRef, useState } from "react";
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
import { PrivacyVeil } from "../components/PrivacyVeil";
import type { LiveTransport } from "../transport/types";

type Props = {
  mode: "local" | "mail" | "live";
  host?: boolean;
  channel?: RTCDataChannel;
  transport?: LiveTransport;
  fragment?: string;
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

export default function Duel({ mode, host, channel, transport, fragment, onDone }: Props) {
  const local = mode === "local",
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
  const secrets = useRef<string[]>([]),
    active = useRef(false),
    current = useRef<State | undefined>(undefined);
  function update(next: State) {
    current.current = next;
    setState(next);
    setReady(false);
    if (next.done) onDone?.();
  }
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
      replay(fresh()).then((s) => {
        if (!cancelled) update(s);
      });
    }
    let unsubTransport: (() => void) | undefined;
    if (live && transport) {
      unsubTransport = transport.onMessage(async (data) => {
        try {
          if (receiving || typeof data !== "string" || data.length > 1200)
            throw Error();
          receiving = true;
          const raw = JSON.parse(data),
            prev = current.current?.log;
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
          const raw = JSON.parse(data),
            prev = current.current?.log;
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
  }, [live, channel, transport, host, fragment, unlockAttempt]);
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
          m: log.m.concat(local ? secrets.current : [secrets.current[player]]),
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
  const waiting = live && state?.player !== (host ? 0 : 1);
  return (
    <div className="play duel-play">
      <small>
        {local
          ? "Pass & play"
          : live
            ? "Live nearby · Player " + (host ? 1 : 2)
            : v2Mail
              ? "By message · v2 encrypted"
              : "By message · encrypted"}
      </small>
      <h2>Tide Vault</h2>
      {inApp && (
        <div className="salvo-banner" role="alert">
          In-app browser detected. Open this link in Safari or Chrome so your
          match keys stay saved.
        </div>
      )}
      <details className="rules-disclosure">
        <summary>How to play</summary>
        <p>
          Six pearls each. Secretly bid 0–4 per tide. Both pay; high bid takes
          the stars (2, 3, 2). Ties carry forward; the last tie washes away. Most
          stars wins, equal scores draw.
        </p>
        <p>
          Friendly play only. Both bids lock before either opens. Players can
          still abandon a round.
        </p>
        {v2Mail ? (
          <p>
            No manual key sharing needed. Send each new link back and forth in
            the same browser profile so your private bid stays locked.
          </p>
        ) : (
          mail && (
            <p>
              Send the key separately once. Use the same browser throughout:
              clearing its storage loses pending bids. Exchange a link after
              every lock and reveal, including the final result.
            </p>
          )
        )}
      </details>
      {legacyMail && (
        <div className="duel-mail-box">
          <label htmlFor="key">
            Shared key
            <input
              id="key"
              type={fragment && !state ? "password" : "text"}
              autoComplete="off"
              spellCheck={false}
              style={{ width: "100%", boxSizing: "border-box" }}
              value={key}
              readOnly={!fragment || !!state}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setKey(e.target.value.trim())}
            />
          </label>
          {fragment && !state && (
            <button id="unlock" disabled={busy} onClick={unlock}>
              Open turn
            </button>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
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
        <p role="status">Waiting for Player 1 to lock a bid…</p>
      )}
      {state && (
        <>
          <div className="duel-scores" aria-label="Scores and pearls">
            {state.scores.map((score, i) => {
              const isActive = !state.done && !waiting && state.player === i;
              const coins = state.coins[i];
              return (
                <div
                  key={i}
                  className={`duel-score-card${isActive ? " active" : ""}`}
                >
                  <div className="duel-score-head">
                    <strong>P{i + 1}</strong>
                    <span className="duel-stars">{score} ★</span>
                  </div>
                  <div
                    className="duel-pearls"
                    aria-label={`${coins} of ${TOTAL_PEARLS} pearls remaining`}
                  >
                    {Array.from({ length: TOTAL_PEARLS }, (_, j) => (
                      <span
                        key={j}
                        aria-hidden="true"
                        className={j < coins ? "pearl on" : "pearl off"}
                      >
                        {j < coins ? "●" : "○"}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="duel-tides" aria-label="Tide progress">
            {TIDE_STARS.map((base, i) => {
              const round = state.rounds[i];
              const isCurrent = !state.done && state.rounds.length === i;
              const label = round
                ? round.a === round.b
                  ? `Tie (${round.a}/${round.b})`
                  : `P${round.a > round.b ? 1 : 2} +${round.pot}★ (${round.a}/${round.b})`
                : isCurrent
                  ? `Pot: ${state.pot}★`
                  : `${base}★`;
              return (
                <div
                  key={i}
                  className={`duel-tide${round ? " done" : isCurrent ? " current" : ""}`}
                >
                  <small>Tide {i + 1}</small>
                  <span>{label}</span>
                </div>
              );
            })}
          </div>
          {state.done ? (
            <div className="duel-result-card">
              <h3 id="duelResult" role="status">
                {state.scores[0] === state.scores[1]
                  ? "Draw"
                  : `Player ${state.scores[0] > state.scores[1] ? 1 : 2} wins!`}
              </h3>
              {local && (
                <button
                  id="again"
                  onClick={async () => update(await replay(fresh()))}
                >
                  Play again
                </button>
              )}
            </div>
          ) : (
            <>
              <h3>
                Tide {state.rounds.length + 1} / 3 · {state.pot} ★
              </h3>
              {!out &&
                !error &&
                (waiting ? (
                  <p role="status">
                    Waiting for Player {state.player + 1} to{" "}
                    {state.phase < 2 ? "lock" : "reveal"}…
                  </p>
                ) : state.phase >= 2 ? (
                  <button
                    id={local ? "both" : "reveal"}
                    disabled={busy}
                    onClick={() => act()}
                  >
                    {local
                      ? "Both ready · open bids"
                      : `Player ${state.player + 1} · reveal locked bid`}
                  </button>
                ) : local && !ready ? (
                  <PrivacyVeil
                    playerNumber={state.player + 1}
                    buttonId="ready"
                    onReady={() => setReady(true)}
                  />
                ) : (
                  <>
                    <p>Player {state.player + 1} · tap to lock your bid</p>
                    <div className="duel-bids">
                      {Array.from(
                        { length: 1 + Math.min(4, state.coins[state.player]) },
                        (_, n) => (
                          <button
                            key={n}
                            id={"bid" + n}
                            className="duel-bid-card"
                            disabled={busy}
                            onClick={() => act(n)}
                          >
                            <span className="duel-bid-num">{n}</span>
                            <span className="duel-bid-dots" aria-hidden="true">
                              {n === 0 ? "–" : "●".repeat(n)}
                            </span>
                          </button>
                        ),
                      )}
                    </div>
                  </>
                ))}
            </>
          )}
          {out && (
            <div className="duel-share-box">
              <label htmlFor="out">
                Send {state.done ? "the result" : "this turn"} to Player{" "}
                {state.player + 1}
              </label>
              <textarea
                style={{ width: "100%", boxSizing: "border-box" }}
                id="out"
                value={out}
                readOnly
                rows={3}
                onFocus={(e) => e.target.select()}
              />
              <div className="row">
                <button
                  type="button"
                  className="alt"
                  onClick={async () => {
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
                  }}
                >
                  Share / Copy link
                </button>
                {shareStatus && <small role="status">{shareStatus}</small>}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
