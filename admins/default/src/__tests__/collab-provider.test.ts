import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import type { CollabTokenResult, EditorPresence, EntrySavedCollabEvent } from "@/api/types";
import {
  MESSAGE_AWARENESS,
  MESSAGE_SYNC,
  OvertCollabProvider,
  type CollabStateSnapshot,
} from "@/lib/collab-provider";

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readonly url: string;
  binaryType: BinaryType = "blob";
  readyState = MockWebSocket.CONNECTING;

  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;

  readonly sent: Array<string | Uint8Array> = [];
  closeCalls = 0;

  constructor(url: string) {
    this.url = url;
  }

  send(data: string | ArrayBuffer | ArrayBufferView): void {
    if (this.readyState !== MockWebSocket.OPEN) {
      throw new Error("Socket not open");
    }
    if (typeof data === "string") {
      this.sent.push(data);
    } else if (data instanceof ArrayBuffer) {
      this.sent.push(new Uint8Array(data));
    } else {
      this.sent.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    }
  }

  close(): void {
    this.closeCalls += 1;
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.({ code: 1000, reason: "" } as CloseEvent);
  }

  simulateOpen(): void {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.(new Event("open"));
  }

  simulateTextMessage(payload: Record<string, unknown>): void {
    this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent);
  }

  simulateBinaryMessage(bytes: Uint8Array): void {
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    this.onmessage?.({ data: ab } as MessageEvent);
  }
}

const SELF_EDITOR: EditorPresence = {
  userId: "u-1",
  name: "Alice Editor",
  email: "alice@example.com",
  role: "editor",
  color: "#2563EB",
  canEdit: true,
  tabs: 1,
  connectedAt: "2026-01-01T00:00:00Z",
  lastSeenAt: "2026-01-01T00:00:00Z",
};

const PEER_EDITOR: EditorPresence = {
  userId: "u-2",
  name: "Bob Writer",
  email: "bob@example.com",
  role: "writer",
  color: "#DC2626",
  canEdit: true,
  activeField: "Body",
  tabs: 1,
  connectedAt: "2026-01-01T00:01:00Z",
  lastSeenAt: "2026-01-01T00:01:00Z",
};

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe("OvertCollabProvider", () => {
  const OriginalWebSocket = globalThis.WebSocket;

  beforeEach(() => {
    vi.stubGlobal("WebSocket", MockWebSocket as unknown as typeof WebSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (OriginalWebSocket) {
      globalThis.WebSocket = OriginalWebSocket;
    }
  });

  it("mints a ticket, opens WebSocket, completes handshake, relays Yjs updates, and tracks presence", async () => {
    const sockets: MockWebSocket[] = [];
    const snapshots: CollabStateSnapshot[] = [];
    const savedEvents: EntrySavedCollabEvent[] = [];

    const mintToken = vi.fn<() => Promise<CollabTokenResult>>().mockResolvedValue({
      ticket: "tok-123",
      expiresAt: "2026-01-01T01:00:00Z",
      canEdit: true,
      wsPath: "/admin-api/v1/sites/default/collections/posts/entries/ent-1/collab",
    });

    const provider = new OvertCollabProvider({
      mintToken,
      webSocketFactory: (url) => {
        const ws = new MockWebSocket(url);
        sockets.push(ws);
        return ws as unknown as WebSocket;
      },
      buildWsUrl: (wsPath, ticket) => `ws://localhost:5173${wsPath}?ticket=${encodeURIComponent(ticket)}`,
      onStateChange: (s) => snapshots.push(s),
      onEntrySaved: (evt) => savedEvents.push(evt),
      pingIntervalMs: 0,
    });

    provider.connect();
    await flushMicrotasks();

    expect(mintToken).toHaveBeenCalledTimes(1);
    expect(sockets).toHaveLength(1);
    const ws = sockets[0]!;
    expect(ws.url).toBe(
      "ws://localhost:5173/admin-api/v1/sites/default/collections/posts/entries/ent-1/collab?ticket=tok-123",
    );
    expect(ws.binaryType).toBe("arraybuffer");

    // Open socket -> sends SyncStep1 + QueryAwareness
    ws.simulateOpen();
    expect(provider.status).toBe("connected");
    const syncFrames = ws.sent.filter((m): m is Uint8Array => m instanceof Uint8Array);
    expect(syncFrames.length).toBeGreaterThanOrEqual(1);
    const firstDec = decoding.createDecoder(syncFrames[0]!);
    expect(decoding.readVarUint(firstDec)).toBe(MESSAGE_SYNC);
    expect(decoding.readVarUint(firstDec)).toBe(syncProtocol.messageYjsSyncStep1);

    // Server sends welcome + presence.state
    ws.simulateTextMessage({
      type: "welcome",
      roomId: "site-1:ent-1",
      self: SELF_EDITOR,
      editors: [SELF_EDITOR],
      entryVersion: 2,
      entryEtag: "etag-2",
      entryStatus: "draft",
    });
    ws.simulateTextMessage({
      type: "presence.state",
      editors: [SELF_EDITOR],
    });

    expect(provider.synced).toBe(true);
    expect(provider.roomId).toBe("site-1:ent-1");
    expect(provider.editors).toHaveLength(1);
    expect(provider.self?.color).toBe("#2563EB");

    // Remote peer joins and sends presence.state
    ws.simulateTextMessage({
      type: "presence.state",
      editors: [SELF_EDITOR, PEER_EDITOR],
    });
    expect(provider.editors).toHaveLength(2);
    expect(provider.editors[1]?.activeField).toBe("Body");

    // Local Yjs update is encoded and sent over WS when canEdit === true
    const sentBeforeEdit = ws.sent.length;
    provider.doc.getMap("fields").set("title", "Collaborative Title");
    expect(ws.sent.length).toBeGreaterThan(sentBeforeEdit);
    const outgoingBinary = ws.sent[ws.sent.length - 1] as Uint8Array;
    const outDec = decoding.createDecoder(outgoingBinary);
    expect(decoding.readVarUint(outDec)).toBe(MESSAGE_SYNC);
    expect(decoding.readVarUint(outDec)).toBe(syncProtocol.messageYjsUpdate);

    // Remote peer Yjs update is applied to local Y.Doc without echoing back
    const remoteDoc = new Y.Doc();
    let capturedRemoteUpdate: Uint8Array | null = null;
    remoteDoc.on("update", (u: Uint8Array) => {
      capturedRemoteUpdate = u;
    });
    remoteDoc.getMap("fields").set("excerpt", "Live from Bob");
    expect(capturedRemoteUpdate).not.toBeNull();

    const incomingEnc = encoding.createEncoder();
    encoding.writeVarUint(incomingEnc, MESSAGE_SYNC);
    syncProtocol.writeUpdate(incomingEnc, capturedRemoteUpdate!);
    const sentBeforeRemote = ws.sent.length;
    ws.simulateBinaryMessage(encoding.toUint8Array(incomingEnc));

    expect(provider.doc.getMap("fields").get("excerpt")).toBe("Live from Bob");
    expect(ws.sent.length).toBe(sentBeforeRemote);

    // setActiveField sends presence.update text frame (deduplicated)
    provider.setActiveField("Title");
    provider.setActiveField("Title");
    const presenceUpdates = ws.sent
      .filter((m): m is string => typeof m === "string")
      .map((s) => JSON.parse(s) as { type: string; activeField?: string })
      .filter((m) => m.type === "presence.update");
    expect(presenceUpdates).toEqual([{ type: "presence.update", activeField: "Title" }]);

    // Server broadcasts entry.saved event -> invokes callback
    const savedPayload: EntrySavedCollabEvent = {
      type: "entry.saved",
      entryId: "ent-1",
      postType: "posts",
      version: 3,
      etag: "etag-3",
      status: "published",
      actor: { kind: "mcp", id: "key-1", name: "Editorial Agent" },
      updatedAt: "2026-01-01T00:05:00Z",
    };
    ws.simulateTextMessage(savedPayload as unknown as Record<string, unknown>);
    expect(savedEvents).toHaveLength(1);
    expect(savedEvents[0]?.version).toBe(3);
    expect(savedEvents[0]?.actor.name).toBe("Editorial Agent");

    // Clean destroy removes listeners, sends awareness removal, closes WS, and stops updates
    const sentBeforeDestroy = ws.sent.length;
    provider.destroy();
    expect(provider.isDestroyed()).toBe(true);
    expect(ws.closeCalls).toBe(1);
    // Awareness removal frame was sent before closing
    const removalFrame = ws.sent.slice(sentBeforeDestroy).find((m): m is Uint8Array => m instanceof Uint8Array);
    expect(removalFrame).toBeDefined();
    if (removalFrame) {
      const remDec = decoding.createDecoder(removalFrame);
      expect(decoding.readVarUint(remDec)).toBe(MESSAGE_AWARENESS);
    }

    // Mutating doc after destroy does not throw or emit
    expect(() => provider.setActiveField("Ignored")).not.toThrow();
    expect(snapshots.length).toBeGreaterThan(0);
    remoteDoc.destroy();
  });

  it("enforces read-only guard: does not emit Yjs updates or SyncStep2 when canEdit is false", async () => {
    const sockets: MockWebSocket[] = [];
    const onError = vi.fn();

    const provider = new OvertCollabProvider({
      mintToken: vi.fn().mockResolvedValue({
        ticket: "tok-ro",
        expiresAt: "2026-01-01T01:00:00Z",
        canEdit: false,
        wsPath: "/admin-api/v1/sites/default/collections/posts/entries/ent-1/collab",
      }),
      webSocketFactory: (url) => {
        const ws = new MockWebSocket(url);
        sockets.push(ws);
        return ws as unknown as WebSocket;
      },
      buildWsUrl: (wsPath, ticket) => `ws://localhost:5173${wsPath}?ticket=${ticket}`,
      onError,
      pingIntervalMs: 0,
    });

    provider.connect();
    await flushMicrotasks();

    const ws = sockets[0]!;
    ws.simulateOpen();
    ws.simulateTextMessage({
      type: "welcome",
      roomId: "site-1:ent-1",
      self: { ...SELF_EDITOR, role: "viewer", canEdit: false },
      editors: [{ ...SELF_EDITOR, role: "viewer", canEdit: false }],
      entryVersion: 1,
      entryEtag: "etag-1",
      entryStatus: "draft",
    });

    expect(provider.canEdit).toBe(false);
    const sentBeforeMutation = ws.sent.length;

    // Local Y.Doc write should NOT be sent over WS
    provider.doc.getMap("fields").set("title", "Blocked Edit");
    expect(ws.sent.length).toBe(sentBeforeMutation);

    // Incoming SyncStep1 from another peer should NOT produce a SyncStep2 reply from a read-only peer
    const peerDoc = new Y.Doc();
    const step1Enc = encoding.createEncoder();
    encoding.writeVarUint(step1Enc, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(step1Enc, peerDoc);
    ws.simulateBinaryMessage(encoding.toUint8Array(step1Enc));
    expect(ws.sent.length).toBe(sentBeforeMutation);

    // Server error frame forwards to onError callback
    ws.simulateTextMessage({
      type: "error",
      code: "read_only",
      message: "read-only collaborators cannot modify document state",
    });
    expect(onError).toHaveBeenCalledWith(
      "read_only",
      "read-only collaborators cannot modify document state",
    );

    peerDoc.destroy();
    provider.destroy();
  });
});
