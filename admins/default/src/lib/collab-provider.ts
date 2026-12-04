import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as awarenessProtocol from "y-protocols/awareness";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import { ApiError } from "@/api/client";
import type {
  CollabTokenResult,
  EditorPresence,
  EntrySavedCollabEvent,
} from "@/api/types";

export const MESSAGE_SYNC = 0;
export const MESSAGE_AWARENESS = 1;
export const MESSAGE_QUERY_AWARENESS = 3;

export const REMOTE_ORIGIN = Symbol("overt-collab-remote");
export const LOCAL_FIELD_ORIGIN = Symbol("overt-collab-local-field");

export type CollabConnectionStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected";

export interface CollabStateSnapshot {
  status: CollabConnectionStatus;
  synced: boolean;
  canEdit: boolean;
  self: EditorPresence | null;
  editors: EditorPresence[];
  roomId: string | null;
}

export interface OvertCollabProviderOptions {
  mintToken: () => Promise<CollabTokenResult>;
  locale?: string;
  ydoc?: Y.Doc;
  webSocketFactory?: (url: string) => WebSocket;
  buildWsUrl?: (wsPath: string, ticket: string, locale?: string) => string;
  onEntrySaved?: (event: EntrySavedCollabEvent) => void;
  onError?: (code: string, message: string) => void;
  onStateChange?: (state: CollabStateSnapshot) => void;
  maxReconnectAttempts?: number;
  baseReconnectDelayMs?: number;
  syncSettleMs?: number;
  pingIntervalMs?: number;
}

interface WelcomeMessage {
  type: "welcome";
  roomId: string;
  self: EditorPresence;
  editors: EditorPresence[];
  entryVersion: number;
  entryEtag: string;
  entryStatus: string;
}

interface PresenceStateMessage {
  type: "presence.state";
  editors: EditorPresence[];
}

interface ErrorControlMessage {
  type: "error";
  code: string;
  message: string;
}

interface PongControlMessage {
  type: "pong";
}

type ServerControlMessage =
  | WelcomeMessage
  | PresenceStateMessage
  | EntrySavedCollabEvent
  | ErrorControlMessage
  | PongControlMessage;

const DEFAULT_MAX_RECONNECT_ATTEMPTS = 5;
const DEFAULT_BASE_RECONNECT_DELAY_MS = 800;
const MAX_RECONNECT_DELAY_MS = 16_000;
const DEFAULT_SYNC_SETTLE_MS = 300;
const DEFAULT_PING_INTERVAL_MS = 25_000;

function defaultBuildWsUrl(wsPath: string, ticket: string, locale?: string): string {
  const protocol =
    typeof window !== "undefined" && window.location.protocol === "https:"
      ? "wss:"
      : "ws:";
  const host = typeof window !== "undefined" ? window.location.host : "localhost";
  const sep = wsPath.includes("?") ? "&" : "?";
  let url = `${protocol}//${host}${wsPath}${sep}ticket=${encodeURIComponent(ticket)}`;
  if (locale && !wsPath.includes("locale=")) {
    url += `&locale=${encodeURIComponent(locale)}`;
  }
  return url;
}

function normalizeColor(color: string | undefined): string {
  if (color && /^#[0-9a-fA-F]{6}$/.test(color)) {
    return color;
  }
  return "#2563EB";
}

function isNonRetryableTokenError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.status === 400 || err.status === 401 || err.status === 403 || err.status === 404;
  }
  return false;
}

export class OvertCollabProvider {
  readonly doc: Y.Doc;
  readonly awareness: awarenessProtocol.Awareness;

  private readonly ownsDoc: boolean;
  private readonly options: OvertCollabProviderOptions;
  private readonly maxReconnectAttempts: number;
  private readonly baseReconnectDelayMs: number;
  private readonly syncSettleMs: number;
  private readonly pingIntervalMs: number;

  private ws: WebSocket | null = null;
  private destroyed = false;
  private connectGen = 0;

  private _status: CollabConnectionStatus = "disconnected";
  private _synced = false;
  private _canEdit = false;
  private _self: EditorPresence | null = null;
  private _editors: EditorPresence[] = [];
  private _roomId: string | null = null;

  private receivedWelcome = false;
  private lastActiveField = "";
  private reconnectAttempts = 0;

  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private syncSettleTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;

  private readonly listeners = new Set<(state: CollabStateSnapshot) => void>();

  constructor(options: OvertCollabProviderOptions) {
    this.options = options;
    this.ownsDoc = !options.ydoc;
    this.doc = options.ydoc ?? new Y.Doc();
    this.awareness = new awarenessProtocol.Awareness(this.doc);
    this.maxReconnectAttempts = options.maxReconnectAttempts ?? DEFAULT_MAX_RECONNECT_ATTEMPTS;
    this.baseReconnectDelayMs = options.baseReconnectDelayMs ?? DEFAULT_BASE_RECONNECT_DELAY_MS;
    this.syncSettleMs = options.syncSettleMs ?? DEFAULT_SYNC_SETTLE_MS;
    this.pingIntervalMs = options.pingIntervalMs ?? DEFAULT_PING_INTERVAL_MS;

    this.doc.on("update", this.handleDocUpdate);
    this.awareness.on("update", this.handleAwarenessUpdate);
  }

  get status(): CollabConnectionStatus {
    return this._status;
  }

  get synced(): boolean {
    return this._synced;
  }

  get canEdit(): boolean {
    return this._canEdit;
  }

  get self(): EditorPresence | null {
    return this._self;
  }

  get editors(): EditorPresence[] {
    return this._editors;
  }

  get roomId(): string | null {
    return this._roomId;
  }

  isDestroyed(): boolean {
    return this.destroyed;
  }

  getSnapshot(): CollabStateSnapshot {
    return {
      status: this._status,
      synced: this._synced,
      canEdit: this._canEdit,
      self: this._self,
      editors: this._editors,
      roomId: this._roomId,
    };
  }

  subscribe(listener: (state: CollabStateSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  connect(): void {
    if (this.destroyed) return;
    if (!this.options.webSocketFactory && typeof globalThis.WebSocket !== "function") {
      this._status = "disconnected";
      this.emitState();
      return;
    }

    this.clearReconnectTimer();
    this.reconnectAttempts = 0;
    this._status = "connecting";
    this.emitState();
    void this.openSocket();
  }

  setActiveField(activeField: string): void {
    if (this.destroyed) return;
    const normalized = activeField.trim();
    if (normalized === this.lastActiveField) return;
    this.lastActiveField = normalized;
    this.sendText({ type: "presence.update", activeField: normalized });
  }

  destroy(): void {
    if (this.destroyed) return;

    // Broadcast explicit awareness removal while socket and listener are still active.
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        awarenessProtocol.removeAwarenessStates(this.awareness, [this.doc.clientID], "local");
      } catch {
        // Ignore cleanup errors on closing socket.
      }
    }

    this.destroyed = true;
    this.connectGen++;

    this.clearReconnectTimer();
    this.clearSyncSettleTimer();
    this.clearPingTimer();

    this.doc.off("update", this.handleDocUpdate);
    this.awareness.off("update", this.handleAwarenessUpdate);

    this.closeSocketCleanly();

    try {
      this.awareness.destroy();
    } catch {
      // Ignore awareness destroy errors.
    }

    if (this.ownsDoc) {
      try {
        this.doc.destroy();
      } catch {
        // Ignore doc destroy errors.
      }
    }

    this._status = "disconnected";
    this._editors = [];
    this.listeners.clear();
  }

  private emitState(): void {
    const snapshot = this.getSnapshot();
    this.options.onStateChange?.(snapshot);
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // Keep other listeners unaffected.
      }
    }
  }

  private async openSocket(): Promise<void> {
    const gen = ++this.connectGen;
    this.closeSocketCleanly();
    this.receivedWelcome = false;
    this.clearSyncSettleTimer();

    let tokenRes: CollabTokenResult;
    try {
      tokenRes = await this.options.mintToken();
    } catch (err) {
      if (this.destroyed || gen !== this.connectGen) return;
      if (isNonRetryableTokenError(err)) {
        this._status = "disconnected";
        this._editors = [];
        this.emitState();
        return;
      }
      this.scheduleReconnect();
      return;
    }

    if (this.destroyed || gen !== this.connectGen) return;

    this._canEdit = Boolean(tokenRes.canEdit);

    const buildUrl = this.options.buildWsUrl ?? defaultBuildWsUrl;
    const wsUrl = buildUrl(tokenRes.wsPath, tokenRes.ticket, this.options.locale);

    let ws: WebSocket;
    try {
      ws = this.options.webSocketFactory
        ? this.options.webSocketFactory(wsUrl)
        : new WebSocket(wsUrl);
      ws.binaryType = "arraybuffer";
    } catch {
      if (this.destroyed || gen !== this.connectGen) return;
      this.scheduleReconnect();
      return;
    }

    this.ws = ws;

    ws.onopen = () => {
      if (this.destroyed || gen !== this.connectGen || this.ws !== ws) return;
      this.reconnectAttempts = 0;
      this._status = "connected";
      this.emitState();

      // 1. Initiate Yjs SyncStep1
      const syncEncoder = encoding.createEncoder();
      encoding.writeVarUint(syncEncoder, MESSAGE_SYNC);
      syncProtocol.writeSyncStep1(syncEncoder, this.doc);
      this.sendBinary(encoding.toUint8Array(syncEncoder));

      // 2. Send local awareness state if present
      if (this.awareness.getLocalState() !== null) {
        const awarenessEncoder = encoding.createEncoder();
        encoding.writeVarUint(awarenessEncoder, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(
          awarenessEncoder,
          awarenessProtocol.encodeAwarenessUpdate(this.awareness, [this.doc.clientID]),
        );
        this.sendBinary(encoding.toUint8Array(awarenessEncoder));
      }

      // 3. Query peer awareness
      const queryEncoder = encoding.createEncoder();
      encoding.writeVarUint(queryEncoder, MESSAGE_QUERY_AWARENESS);
      this.sendBinary(encoding.toUint8Array(queryEncoder));

      // 4. Re-send current activeField if one was already focused
      if (this.lastActiveField) {
        this.sendText({ type: "presence.update", activeField: this.lastActiveField });
      }

      this.startPingTimer();
    };

    ws.onmessage = (event: MessageEvent) => {
      if (this.destroyed || gen !== this.connectGen || this.ws !== ws) return;
      if (typeof event.data === "string") {
        this.handleTextFrame(event.data);
        return;
      }
      if (event.data instanceof ArrayBuffer) {
        this.handleBinaryFrame(new Uint8Array(event.data));
        return;
      }
      if (ArrayBuffer.isView(event.data)) {
        this.handleBinaryFrame(
          new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength),
        );
        return;
      }
      if (typeof Blob !== "undefined" && event.data instanceof Blob) {
        void event.data
          .arrayBuffer()
          .then((buf) => {
            if (this.destroyed || gen !== this.connectGen || this.ws !== ws) return;
            this.handleBinaryFrame(new Uint8Array(buf));
          })
          .catch(() => {
            // Ignore malformed blob frame.
          });
      }
    };

    ws.onerror = () => {
      // onclose handles reconnect transitions consistently.
    };

    ws.onclose = () => {
      if (this.destroyed || gen !== this.connectGen) return;
      if (this.ws === ws) {
        this.ws = null;
      }
      this.clearPingTimer();
      this.clearSyncSettleTimer();
      this.scheduleReconnect();
    };
  }

  private handleTextFrame(raw: string): void {
    let parsed: ServerControlMessage;
    try {
      parsed = JSON.parse(raw) as ServerControlMessage;
    } catch {
      return;
    }
    if (!parsed || typeof parsed !== "object" || typeof parsed.type !== "string") {
      return;
    }

    switch (parsed.type) {
      case "welcome": {
        this.receivedWelcome = true;
        this._roomId = parsed.roomId || null;
        this._self = parsed.self ?? null;
        this._editors = Array.isArray(parsed.editors) ? parsed.editors : [];
        if (parsed.self && typeof parsed.self.canEdit === "boolean") {
          this._canEdit = parsed.self.canEdit;
        }

        // Propagate authoritative server identity & color into awareness for remote carets
        if (parsed.self) {
          this.awareness.setLocalStateField("user", {
            name: parsed.self.name,
            color: normalizeColor(parsed.self.color),
          });
        }

        const alone =
          this._editors.length <= 1 && (parsed.self?.tabs ?? 1) <= 1;
        this.scheduleSyncSettle(alone ? Math.min(50, this.syncSettleMs) : this.syncSettleMs);
        this.emitState();
        break;
      }

      case "presence.state": {
        const editors = Array.isArray(parsed.editors) ? parsed.editors : [];
        this._editors = editors;
        if (this._self) {
          const updatedSelf = editors.find((e) => e.userId === this._self?.userId);
          if (updatedSelf) {
            this._self = updatedSelf;
          }
        }
        // Core delivers: welcome -> buffered updates -> buffered awareness -> presence.state.
        // If we are the sole peer in the room, all buffered frames have already arrived.
        if (
          this.receivedWelcome &&
          !this._synced &&
          editors.length <= 1 &&
          (this._self?.tabs ?? 1) <= 1
        ) {
          this.markSynced(false);
        }
        this.emitState();
        break;
      }

      case "entry.saved": {
        this.options.onEntrySaved?.(parsed);
        break;
      }

      case "error": {
        this.options.onError?.(parsed.code || "collab_error", parsed.message || "Collaboration error");
        break;
      }

      case "pong": {
        break;
      }
    }
  }

  private handleBinaryFrame(payload: Uint8Array): void {
    if (payload.byteLength === 0) return;

    try {
      const decoder = decoding.createDecoder(payload);
      const messageType = decoding.readVarUint(decoder);

      switch (messageType) {
        case MESSAGE_SYNC: {
          const encoder = encoding.createEncoder();
          encoding.writeVarUint(encoder, MESSAGE_SYNC);
          const syncType = syncProtocol.readSyncMessage(
            decoder,
            encoder,
            this.doc,
            REMOTE_ORIGIN,
          );
          // Only emit SyncStep2 replies when this peer has edit privileges (mirrors Core RBAC).
          if (encoding.length(encoder) > 1 && this._canEdit) {
            this.sendBinary(encoding.toUint8Array(encoder));
          }
          if (
            syncType === syncProtocol.messageYjsSyncStep2 ||
            syncType === syncProtocol.messageYjsUpdate
          ) {
            this.markSynced();
          }
          break;
        }

        case MESSAGE_AWARENESS: {
          const update = decoding.readVarUint8Array(decoder);
          awarenessProtocol.applyAwarenessUpdate(this.awareness, update, REMOTE_ORIGIN);
          break;
        }

        case MESSAGE_QUERY_AWARENESS: {
          if (this.awareness.getLocalState() !== null) {
            const encoder = encoding.createEncoder();
            encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
            encoding.writeVarUint8Array(
              encoder,
              awarenessProtocol.encodeAwarenessUpdate(this.awareness, [this.doc.clientID]),
            );
            this.sendBinary(encoding.toUint8Array(encoder));
          }
          break;
        }
      }
    } catch {
      // Ignore malformed binary frames without crashing the editor.
    }
  }

  private readonly handleDocUpdate = (update: Uint8Array, origin: unknown): void => {
    if (this.destroyed || origin === REMOTE_ORIGIN) return;
    if (!this._canEdit) return;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    this.sendBinary(encoding.toUint8Array(encoder));
  };

  private readonly handleAwarenessUpdate = (
    changes: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ): void => {
    if (this.destroyed || origin === REMOTE_ORIGIN) return;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const changedClients = [...changes.added, ...changes.updated, ...changes.removed];
    if (changedClients.length === 0) return;

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(
      encoder,
      awarenessProtocol.encodeAwarenessUpdate(this.awareness, changedClients),
    );
    this.sendBinary(encoding.toUint8Array(encoder));
  };

  private markSynced(emit = true): void {
    this.clearSyncSettleTimer();
    if (!this._synced) {
      this._synced = true;
      if (emit) {
        this.emitState();
      }
    }
  }

  private scheduleSyncSettle(delayMs: number): void {
    if (this._synced) return;
    this.clearSyncSettleTimer();
    this.syncSettleTimer = setTimeout(() => {
      this.syncSettleTimer = null;
      if (!this.destroyed) {
        this.markSynced(true);
      }
    }, Math.max(0, delayMs));
  }

  private scheduleReconnect(): void {
    if (this.destroyed) return;
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this._status = "disconnected";
      this._editors = [];
      this.emitState();
      return;
    }

    const attempt = this.reconnectAttempts;
    this.reconnectAttempts += 1;
    const delayMs = Math.min(
      this.baseReconnectDelayMs * 2 ** attempt,
      MAX_RECONNECT_DELAY_MS,
    );

    this._status = "reconnecting";
    this.emitState();

    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.destroyed) {
        void this.openSocket();
      }
    }, delayMs);
  }

  private startPingTimer(): void {
    this.clearPingTimer();
    if (this.pingIntervalMs <= 0) return;
    this.pingTimer = setInterval(() => {
      if (this.destroyed) {
        this.clearPingTimer();
        return;
      }
      this.sendText({ type: "ping" });
    }, this.pingIntervalMs);
  }

  private sendBinary(data: Uint8Array): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(data);
    } catch {
      // Socket closed mid-send; onclose handles recovery.
    }
  }

  private sendText(payload: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(payload));
    } catch {
      // Socket closed mid-send; onclose handles recovery.
    }
  }

  private closeSocketCleanly(): void {
    const ws = this.ws;
    this.ws = null;
    if (!ws) return;
    ws.onopen = null;
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      try {
        ws.close(1000, "client_disconnect");
      } catch {
        // Ignore close errors.
      }
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearSyncSettleTimer(): void {
    if (this.syncSettleTimer !== null) {
      clearTimeout(this.syncSettleTimer);
      this.syncSettleTimer = null;
    }
  }

  private clearPingTimer(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}
