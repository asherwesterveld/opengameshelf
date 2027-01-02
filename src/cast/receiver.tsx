import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createTrysteroTransport } from "../transport/trystero";
import {
  CAST_NAMESPACE,
  parseDisplayFragment,
  type CastMessage,
} from "./protocol";
import { ReceiverBoard } from "./ReceiverBoard";
import "./receiver.css";

type CafWindow = {
  cast?: {
    framework?: {
      CastReceiverContext?: {
        getInstance: () => {
          addCustomMessageListener: (
            namespace: string,
            listener: (event: { data?: unknown }) => void,
          ) => void;
          start: (options?: Record<string, unknown>) => void;
        };
      };
      system?: {
        MessageType?: {
          JSON: string;
        };
      };
    };
  };
};

function getCafWindow(): CafWindow {
  return window as unknown as CafWindow;
}

function isCastMessage(value: unknown): value is CastMessage {
  if (!value || typeof value !== "object") return false;
  const v = value as { type?: unknown };
  return v.type === "idle" || v.type === "snapshot" || v.type === "interactive";
}

function loadCafReceiverSdk(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (getCafWindow().cast?.framework?.CastReceiverContext) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src =
      "https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Cast Receiver SDK failed to load"));
    document.head.appendChild(script);
  });
}

function ReceiverApp() {
  const [message, setMessage] = useState<CastMessage>({ type: "idle" });
  const [connStatus, setConnStatus] = useState("Connecting…");

  useEffect(() => {
    const parsed = parseDisplayFragment(location.hash);
    if (parsed) {
      let active = true;
      let leaveFn: (() => Promise<void>) | null = null;
      setConnStatus("Waiting for phone…");
      createTrysteroTransport({
        roomId: parsed.roomId,
        password: parsed.password,
        isHost: false,
      })
        .then((transport) => {
          if (!active) {
            void transport.leave();
            return;
          }
          leaveFn = () => transport.leave();
          transport.onPeerJoin(() => {
            if (active) setConnStatus("Connected");
          });
          transport.onPeerLeave(() => {
            if (active) setConnStatus("Waiting for phone…");
          });
          transport.onStatusChange((st) => {
            if (!active) return;
            if (st === "connected") setConnStatus("Connected");
            else if (st === "reconnecting") setConnStatus("Reconnecting…");
            else if (st === "timeout") setConnStatus("Connection timed out");
            else if (st === "waiting") setConnStatus("Waiting for phone…");
          });
          transport.onMessage((payload) => {
            if (!active) return;
            let data = payload;
            if (typeof data === "string") {
              try {
                data = JSON.parse(data);
              } catch {
                return;
              }
            }
            if (isCastMessage(data)) {
              setMessage(data);
              setConnStatus("Connected");
            }
          });
        })
        .catch(() => {
          if (active) setConnStatus("Offline");
        });
      return () => {
        active = false;
        if (leaveFn) void leaveFn();
      };
    }

    // Google Cast Custom Web Receiver mode
    setConnStatus("Cast ready");
    loadCafReceiverSdk()
      .then(() => {
        const ctx = getCafWindow().cast?.framework?.CastReceiverContext?.getInstance();
        if (!ctx) {
          setConnStatus("Standby");
          return;
        }
        ctx.addCustomMessageListener(CAST_NAMESPACE, (event) => {
          let data = event?.data;
          if (typeof data === "string") {
            try {
              data = JSON.parse(data);
            } catch {
              return;
            }
          }
          if (isCastMessage(data)) {
            setMessage(data);
            setConnStatus("Connected");
          }
        });
        const jsonType =
          getCafWindow().cast?.framework?.system?.MessageType?.JSON || "JSON";
        ctx.start({
          disableIdleTimeout: true,
          customNamespaces: {
            [CAST_NAMESPACE]: jsonType,
          },
        });
      })
      .catch(() => {
        setConnStatus("Display standby");
      });
  }, []);

  return <ReceiverBoard message={message} connectionStatus={connStatus} />;
}

createRoot(document.getElementById("receiver-root")!).render(<ReceiverApp />);
