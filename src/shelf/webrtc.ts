import { createRoot } from "react-dom/client";
import { createElement } from "react";
import { Table } from "../App";
import { RuleTable } from "../RuleTable";
import { play as match, rules } from "../engine/play";
import { enc, pack, unpack } from "../crypto/legacy";
import {
  $,
  channel,
  clear,
  epoch,
  fail,
  link,
  output,
  pc,
  setChannel,
  setPeer,
  setRoot,
  show,
} from "./dom";
import { board, replay, triplet } from "./triplet";

export function parseInvite(text: string) {
  const frag = text.split("#").pop() || "";
  const mNew =
    /^join_([a-z]{1,16})_([0-9a-f]{1,512}|z)_([a-zA-Z0-9_-]{1,15000})$/.exec(
      frag,
    );
  const mOld =
    /^join\.([a-z]{1,16})\.([0-9a-f]{0,512})\.([a-zA-Z0-9_-]{1,15000})$/.exec(
      frag,
    );
  const m = mNew || mOld;
  if (!m) throw Error();
  const id = m[1];
  const history = mNew && m[2] === "z" ? "" : m[2];
  const code = m[3];
  if (id === "triplet") replay(history);
  else if (id === "duel") {
    if (history) throw Error();
  } else match(id, history);
  return { id, history, code };
}

export function live(
  id: string,
  start = "",
  offer = "",
  deps: {
    catalog: Record<string, [string, string, string]>;
    enter: (id: string) => void;
    panel: (id: string, mode: string) => void;
    duel: (
      mode: "local" | "mail" | "live",
      props?: {
        host?: boolean;
        channel?: RTCDataChannel;
        fragment?: string;
        onDone?: () => void;
      },
    ) => void;
  },
) {
  deps.enter(id);
  const classic = id === "triplet";
  const label = id + "1" + (start ? ":" + start : "");
  const title = classic
    ? "Triplet"
    : id === "duel"
      ? "Tide Vault"
      : deps.catalog[id][0];
  const step = id === "dice" ? 6 : 1;
  clear();
  const token = epoch;
  show(
    `<div class=play><small>Live nearby · WebRTC · Two players</small><h2>${title}</h2><p>Stay on this page. Send the invite link to a friend. They open it, tap Join game and send the answer back. Paste the answer here. Use a trusted chat: codes may reveal network addresses.</p><button id=host>Create invite</button><section id=send></section><label id=prompt for=signal>Or paste an invite</label><textarea id=signal maxlength=16000></textarea><button id=apply>Join game</button><p>No relay. If the connection fails, try By message instead.</p></div>`,
  );
  let host = false;
  let duelDone = false;
  let log = start;
  if (offer) {
    $<HTMLTextAreaElement>("signal").value = offer;
    $("host").hidden = true;
    $("prompt").textContent =
      `Invite received${start ? " · resume after " + start.length / step + " moves" : ""}. Join only if you trust the sender.`;
    try {
      history.replaceState(null, "", location.href.split("#")[0]);
    } catch {
      // ignore history errors
    }
  }
  function stop() {
    if (epoch !== token) return;
    const complete =
      id === "duel"
        ? duelDone
        : Boolean(log && (classic ? replay(log).result : match(id, log).done));
    clear();
    if (complete) return;
    show(
      `<h2>Connection ended</h2><p>${log && host ? "Invite your friend back from your last recorded turn. Unbanked dice reset." : log ? "Ask the host for a fresh link to continue." : "Try another invite or play by message."}</p>${host && log ? "<button id=reconnect>Reconnect from last move</button>" : ""}<button id=retry>Start new connection</button>`,
    );
    const reconnect = document.getElementById("reconnect");
    if (reconnect) {
      reconnect.onclick = () => {
        live(id, log, "", deps);
        $("host").click();
      };
    }
    $("retry").onclick = () => live(id, "", "", deps);
  }
  function connect(): RTCPeerConnection {
    const peer = new RTCPeerConnection({
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun.cloudflare.com:3478" },
      ],
    });
    setPeer(peer);
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "disconnected") {
        setTimeout(() => {
          if (peer.connectionState === "disconnected") stop();
        }, 8000);
      }
      if (["failed", "closed"].includes(peer.connectionState)) stop();
    };
    return peer;
  }
  function listen(dc: RTCDataChannel) {
    if (epoch !== token || channel || dc.label !== label) {
      dc.close();
      return;
    }
    setChannel(dc);
    const myTurn = () => (log.length / step) % 2 === (host ? 0 : 1);
    const validate = (next: unknown, local: boolean): next is string => {
      if (
        epoch !== token ||
        typeof next !== "string" ||
        next.length !== log.length + step ||
        !next.startsWith(log) ||
        myTurn() !== local
      ) {
        throw Error();
      }
      if (classic) replay(next);
      else match(id, next);
      return true;
    };
    const send = (next: string) => {
      try {
        validate(next, true);
        dc.send(next);
        log = next;
        draw();
      } catch {
        stop();
      }
    };
    const draw = () => {
      if (classic) board(log, myTurn(), send);
      else {
        const Comp = rules[id] ? RuleTable : Table;
        activeRoot?.render(
          createElement(Comp as typeof Table, {
            key: log,
            kind: id as "race" | "dice",
            log,
            play: myTurn() ? send : undefined,
          }),
        );
      }
    };
    let activeRoot: ReturnType<typeof createRoot> | null = null;
    dc.onopen = () => {
      if (epoch !== token) return;
      if (id === "duel") {
        dc.onmessage = null;
        deps.duel("live", {
          host,
          channel: dc,
          onDone: () => {
            duelDone = true;
          },
        });
        return;
      }
      if (classic) triplet("Live nearby · connected", deps.enter);
      else {
        deps.panel(id, "Live nearby · connected");
        activeRoot = createRoot($("panel"));
        setRoot(activeRoot);
      }
      draw();
    };
    dc.onclose = dc.onerror = stop;
    dc.onmessage = ({ data }) => {
      try {
        if (validate(data, false)) {
          log = data;
          draw();
        }
      } catch {
        stop();
      }
    };
  }
  async function publish(peer: RTCPeerConnection) {
    await peer.setLocalDescription(
      await (host ? peer.createOffer() : peer.createAnswer()),
    );
    if (peer.iceGatheringState !== "complete") {
      await new Promise<void>((resolve) => {
        peer.onicegatheringstatechange = () => {
          if (peer.iceGatheringState === "complete") resolve();
        };
        setTimeout(resolve, 3000);
      });
    }
    if (epoch !== token || !document.getElementById("signal")) return;
    output(
      (host ? link(`join_${id}_${start || "z"}_`) : "") +
        pack(enc.encode(peer.localDescription!.sdp)),
      host ? "Send invite" : "Send answer",
    );
    $<HTMLTextAreaElement>("signal").value = "";
    if (host) {
      $("prompt").textContent = "Paste their answer";
      $("apply").textContent = "Connect";
      $<HTMLButtonElement>("apply").disabled = false;
    } else {
      $("signal").hidden = $("prompt").hidden = $("apply").hidden = true;
    }
  }
  function busy() {
    $<HTMLButtonElement>("host").disabled =
      $<HTMLButtonElement>("apply").disabled = true;
  }
  $("host").onclick = async () => {
    busy();
    host = true;
    try {
      const peer = connect();
      listen(peer.createDataChannel(label));
      await publish(peer);
    } catch {
      stop();
    }
  };
  $("apply").onclick = async () => {
    const code = $<HTMLTextAreaElement>("signal").value.trim();
    if (!code) return fail("Paste a connection code first.");
    busy();
    try {
      let payload = code;
      if (!host && (code.includes("#join") || code.startsWith("join_") || code.startsWith("join."))) {
        const invite = parseInvite(code);
        if (invite.id !== id) throw Error();
        if (invite.history !== start) {
          live(id, invite.history, invite.code, deps);
          return;
        }
        payload = invite.code;
      }
      const sdp = new TextDecoder().decode(unpack(payload));
      if (!sdp.includes("m=application ") || /\nm=(audio|video)/.test(sdp)) {
        throw Error();
      }
      const peer = host ? pc! : connect();
      if (!host) peer.ondatachannel = (e) => listen(e.channel);
      await peer.setRemoteDescription({
        type: host ? "answer" : "offer",
        sdp,
      });
      if (!host) await publish(peer);
      else if (epoch === token && document.getElementById("apply")) {
        $("apply").textContent = "Connecting…";
      }
    } catch {
      stop();
    }
  };
}
