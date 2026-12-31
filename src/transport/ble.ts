import { BluetoothLowEnergy } from "@capgo/capacitor-bluetooth-low-energy";
import type { PluginListenerHandle } from "@capacitor/core";
import { chunkEnvelope, FrameReassembler, type BleEnvelope } from "./framing";
import type { LiveTransport, TransportStatus } from "./types";

export const OGS_BLE_SERVICE = "7a4b9c10-5e2d-4f8a-9b3c-1d2e3f4a5b60";
export const OGS_BLE_TX_CHAR = "7a4b9c10-5e2d-4f8a-9b3c-1d2e3f4a5b61";
export const OGS_BLE_RX_CHAR = "7a4b9c10-5e2d-4f8a-9b3c-1d2e3f4a5b62";

const DEFAULT_MAX_CHUNK = 180;

export type BleReadyResult =
  | { ok: true }
  | {
      ok: false;
      reason: "unavailable" | "permission-denied" | "bluetooth-off" | "location-off";
      message: string;
      canOpenSettings: boolean;
    };

let seq = 0;
function nextMsgId(): string {
  seq += 1;
  return `m${seq}`;
}

function sameUuid(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

export function openBleSettings(): Promise<void> {
  return BluetoothLowEnergy.openBluetoothSettings().catch(() => {});
}

export function openLocSettings(): Promise<void> {
  return BluetoothLowEnergy.openLocationSettings().catch(() => {});
}

export async function ensureBleReady(
  mode: "central" | "peripheral",
): Promise<BleReadyResult> {
  try {
    await BluetoothLowEnergy.initialize({ mode, showPowerAlert: true });
  } catch {
    return {
      ok: false,
      reason: "unavailable",
      message: "Bluetooth is not available on this device.",
      canOpenSettings: false,
    };
  }

  try {
    const { available } = await BluetoothLowEnergy.isAvailable();
    if (!available) {
      return {
        ok: false,
        reason: "unavailable",
        message: "Bluetooth hardware is not available on this device.",
        canOpenSettings: false,
      };
    }
  } catch {
    // proceed to permission check
  }

  try {
    const perms = await BluetoothLowEnergy.requestPermissions();
    if (perms.bluetooth === "denied") {
      return {
        ok: false,
        reason: "permission-denied",
        message: "Bluetooth permission is required to connect with nearby players.",
        canOpenSettings: false,
      };
    }
  } catch {
    return {
      ok: false,
      reason: "permission-denied",
      message: "Could not obtain Bluetooth permission.",
      canOpenSettings: false,
    };
  }

  try {
    const { enabled } = await BluetoothLowEnergy.isEnabled();
    if (!enabled) {
      return {
        ok: false,
        reason: "bluetooth-off",
        message: "Turn on Bluetooth to host or join a nearby table.",
        canOpenSettings: true,
      };
    }
  } catch {
    // continue
  }

  if (mode === "central") {
    try {
      const { enabled: locEnabled } = await BluetoothLowEnergy.isLocationEnabled();
      if (!locEnabled) {
        return {
          ok: false,
          reason: "location-off",
          message:
            "Turn on Location Services to scan for nearby Bluetooth tables on this Android version.",
          canOpenSettings: true,
        };
      }
    } catch {
      // Not required on iOS or newer Android
    }
  }

  return { ok: true };
}

export async function createBleHostTransport(opts: {
  gameName: string;
  tableCode: string;
}): Promise<LiveTransport> {
  const shortGame = opts.gameName.replace(/[^A-Za-z0-9]/g, "").slice(0, 8) || "Game";
  const advName = `OGS-${shortGame}-${opts.tableCode}`;

  await BluetoothLowEnergy.addGattService({
    service: OGS_BLE_SERVICE,
    characteristics: [
      {
        uuid: OGS_BLE_TX_CHAR,
        properties: {
          read: true,
          notify: true,
          write: false,
          writeWithoutResponse: false,
          broadcast: false,
          indicate: false,
          authenticatedSignedWrites: false,
          extendedProperties: false,
        },
        value: [0x00],
      },
      {
        uuid: OGS_BLE_RX_CHAR,
        properties: {
          read: false,
          notify: false,
          write: true,
          writeWithoutResponse: true,
          broadcast: false,
          indicate: false,
          authenticatedSignedWrites: false,
          extendedProperties: false,
        },
        value: [0x00],
      },
    ],
  });

  await BluetoothLowEnergy.startAdvertising({
    name: advName,
    services: [OGS_BLE_SERVICE],
  });

  let closed = false;
  let status: TransportStatus = "waiting";
  const reassembler = new FrameReassembler();
  const peers = new Set<string>();
  const messageHandlers = new Set<(payload: unknown, peerId: string) => void>();
  const joinHandlers = new Set<(peerId: string) => void>();
  const leaveHandlers = new Set<(peerId: string) => void>();
  const statusHandlers = new Set<
    (next: TransportStatus, detail?: string) => void
  >();
  const handles: PluginListenerHandle[] = [];

  const emitStatus = (next: TransportStatus) => {
    if (status === next) return;
    status = next;
    for (const h of statusHandlers) h(next);
  };

  const broadcastEnvelope = async (
    env: BleEnvelope,
    targetDeviceId?: string,
  ) => {
    if (closed) return;
    const chunks = chunkEnvelope(env, DEFAULT_MAX_CHUNK);
    for (const chunk of chunks) {
      await BluetoothLowEnergy.notifyGattCharacteristicChanged({
        service: OGS_BLE_SERVICE,
        characteristic: OGS_BLE_TX_CHAR,
        value: Array.from(chunk),
        ...(targetDeviceId ? { deviceId: targetDeviceId } : {}),
      });
    }
  };

  handles.push(
    await BluetoothLowEnergy.addListener("centralConnected", ({ deviceId }) => {
      if (closed) return;
      peers.add(deviceId);
      emitStatus("connected");
      for (const h of joinHandlers) h(deviceId);
    }),
  );

  handles.push(
    await BluetoothLowEnergy.addListener(
      "centralDisconnected",
      ({ deviceId }) => {
        if (closed) return;
        peers.delete(deviceId);
        reassembler.clear(deviceId);
        for (const h of leaveHandlers) h(deviceId);
        if (peers.size === 0) emitStatus("reconnecting");
      },
    ),
  );

  handles.push(
    await BluetoothLowEnergy.addListener(
      "gattCharacteristicWriteRequest",
      ({ deviceId, service, characteristic, value }) => {
        if (
          closed ||
          !sameUuid(service, OGS_BLE_SERVICE) ||
          !sameUuid(characteristic, OGS_BLE_RX_CHAR)
        ) {
          return;
        }
        const frames = reassembler.push(deviceId, value);
        for (const frame of frames) {
          const sender = frame.from || deviceId;
          for (const h of messageHandlers) h(frame.body, sender);
          // Relay to other connected guests in star topology (3-4P support)
          if (peers.size > 1 && !frame.to) {
            for (const p of peers) {
              if (p !== deviceId) {
                void broadcastEnvelope(frame, p);
              }
            }
          }
        }
      },
    ),
  );

  return {
    kind: "ble",
    selfId: "host",
    isHost: true,
    async send(payload, targetPeerId) {
      const env: BleEnvelope = {
        id: nextMsgId(),
        from: "host",
        ...(targetPeerId ? { to: targetPeerId } : {}),
        body: payload,
      };
      await broadcastEnvelope(env, targetPeerId);
    },
    onMessage(handler) {
      messageHandlers.add(handler);
      return () => messageHandlers.delete(handler);
    },
    onPeerJoin(handler) {
      joinHandlers.add(handler);
      for (const id of peers) handler(id);
      return () => joinHandlers.delete(handler);
    },
    onPeerLeave(handler) {
      leaveHandlers.add(handler);
      return () => leaveHandlers.delete(handler);
    },
    onStatusChange(handler) {
      statusHandlers.add(handler);
      handler(status);
      return () => statusHandlers.delete(handler);
    },
    async leave() {
      if (closed) return;
      closed = true;
      for (const h of handles) {
        try {
          await h.remove();
        } catch {
          // ignore
        }
      }
      handles.length = 0;
      reassembler.clear();
      try {
        await BluetoothLowEnergy.stopAdvertising();
      } catch {
        // ignore
      }
      try {
        await BluetoothLowEnergy.removeGattService({ service: OGS_BLE_SERVICE });
      } catch {
        // ignore
      }
      emitStatus("disconnected");
    },
  };
}

export async function scanBleTables(
  onTable: (table: { deviceId: string; name: string }) => void,
): Promise<() => Promise<void>> {
  const seen = new Set<string>();
  const handle = await BluetoothLowEnergy.addListener(
    "deviceScanned",
    ({ device }) => {
      if (seen.has(device.deviceId)) return;
      seen.add(device.deviceId);
      onTable({
        deviceId: device.deviceId,
        name: device.name || "Open Game Shelf Table",
      });
    },
  );
  await BluetoothLowEnergy.startScan({
    services: [OGS_BLE_SERVICE],
    timeout: 15000,
  });
  let stopped = false;
  return async () => {
    if (stopped) return;
    stopped = true;
    try {
      await handle.remove();
    } catch {
      // ignore
    }
    try {
      await BluetoothLowEnergy.stopScan();
    } catch {
      // ignore
    }
  };
}

export async function connectBleGuestTransport(
  deviceId: string,
): Promise<LiveTransport> {
  const selfId = `g${Math.floor(1000 + Math.random() * 9000)}`;
  let closed = false;
  let status: TransportStatus = "connecting";
  let maxChunk = DEFAULT_MAX_CHUNK;
  const reassembler = new FrameReassembler();
  const messageHandlers = new Set<(payload: unknown, peerId: string) => void>();
  const joinHandlers = new Set<(peerId: string) => void>();
  const leaveHandlers = new Set<(peerId: string) => void>();
  const statusHandlers = new Set<
    (next: TransportStatus, detail?: string) => void
  >();
  const handles: PluginListenerHandle[] = [];

  const emitStatus = (next: TransportStatus) => {
    if (status === next) return;
    status = next;
    for (const h of statusHandlers) h(next);
  };

  await BluetoothLowEnergy.connect({ deviceId });
  try {
    const { mtu } = await BluetoothLowEnergy.requestMtu({ deviceId, mtu: 512 });
    if (mtu && mtu > 23) maxChunk = Math.max(20, mtu - 5);
  } catch {
    // iOS negotiates MTU automatically; keep default safe chunk size
  }
  await BluetoothLowEnergy.discoverServices({ deviceId });
  await BluetoothLowEnergy.startCharacteristicNotifications({
    deviceId,
    service: OGS_BLE_SERVICE,
    characteristic: OGS_BLE_TX_CHAR,
  });

  handles.push(
    await BluetoothLowEnergy.addListener(
      "characteristicChanged",
      ({ deviceId: fromDev, service, characteristic, value }) => {
        if (
          closed ||
          fromDev !== deviceId ||
          !sameUuid(service, OGS_BLE_SERVICE) ||
          !sameUuid(characteristic, OGS_BLE_TX_CHAR)
        ) {
          return;
        }
        const frames = reassembler.push(fromDev, value);
        for (const frame of frames) {
          if (frame.from === selfId) continue;
          if (frame.to && frame.to !== selfId) continue;
          for (const h of messageHandlers) h(frame.body, frame.from);
        }
      },
    ),
  );

  handles.push(
    await BluetoothLowEnergy.addListener(
      "deviceDisconnected",
      ({ deviceId: discDev }) => {
        if (closed || discDev !== deviceId) return;
        for (const h of leaveHandlers) h("host");
        emitStatus("disconnected");
      },
    ),
  );

  emitStatus("connected");

  return {
    kind: "ble",
    selfId,
    isHost: false,
    async send(payload, targetPeerId) {
      if (closed) return;
      const env: BleEnvelope = {
        id: nextMsgId(),
        from: selfId,
        ...(targetPeerId ? { to: targetPeerId } : {}),
        body: payload,
      };
      const chunks = chunkEnvelope(env, maxChunk);
      for (const chunk of chunks) {
        await BluetoothLowEnergy.writeCharacteristic({
          deviceId,
          service: OGS_BLE_SERVICE,
          characteristic: OGS_BLE_RX_CHAR,
          value: Array.from(chunk),
        });
      }
    },
    onMessage(handler) {
      messageHandlers.add(handler);
      return () => messageHandlers.delete(handler);
    },
    onPeerJoin(handler) {
      joinHandlers.add(handler);
      handler("host");
      return () => joinHandlers.delete(handler);
    },
    onPeerLeave(handler) {
      leaveHandlers.add(handler);
      return () => leaveHandlers.delete(handler);
    },
    onStatusChange(handler) {
      statusHandlers.add(handler);
      handler(status);
      return () => statusHandlers.delete(handler);
    },
    async leave() {
      if (closed) return;
      closed = true;
      for (const h of handles) {
        try {
          await h.remove();
        } catch {
          // ignore
        }
      }
      handles.length = 0;
      reassembler.clear();
      try {
        await BluetoothLowEnergy.stopCharacteristicNotifications({
          deviceId,
          service: OGS_BLE_SERVICE,
          characteristic: OGS_BLE_TX_CHAR,
        });
      } catch {
        // ignore
      }
      try {
        await BluetoothLowEnergy.disconnect({ deviceId });
      } catch {
        // ignore
      }
      emitStatus("disconnected");
    },
  };
}
