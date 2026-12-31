import WebSocket, { WebSocketServer } from "ws";
import type { RoomStorage } from "./storage.js";
import { DocumentReplica } from "./document.js";

const maxPayload = 1024 * 1024;

function send(socket: WebSocket, update: Uint8Array): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(update);
}

function receiveUpdates(
  socket: WebSocket,
  apply: (update: Uint8Array) => void,
): void {
  socket.binaryType = "nodebuffer";
  socket.on("message", (data, isBinary) => {
    if (!isBinary || !Buffer.isBuffer(data)) {
      socket.close(1003, "Expected a binary update");
      return;
    }
    try {
      apply(data);
    } catch {
      socket.close(1007, "Invalid document update");
    }
  });
  socket.on("error", () => socket.terminate());
}

type Room = { document: DocumentReplica; peers: Set<WebSocket> };

function roomName(path: string | undefined): string | undefined {
  if (path === "/") return "/";
  return path?.match(/^\/rooms\/([a-z0-9-]{1,40})$/)?.[1];
}

/** Serve named in-memory documents on the local machine. */
export function serveDocument(
  port = 8080,
  storage?: RoomStorage,
  { host = "127.0.0.1", heartbeatMs = 30_000 } = {},
): WebSocketServer {
  const rooms = new Map<string, Room>();
  const server = new WebSocketServer({
    host,
    port,
    maxPayload,
    // This milestone uses Node clients. A browser page cannot join the local server.
    verifyClient: ({ req }: { req: import("node:http").IncomingMessage }) =>
      req.headers.origin === undefined && roomName(req.url) !== undefined,
  });

  const awaitingPong = new Set<WebSocket>();
  const heartbeat = setInterval(() => {
    for (const socket of server.clients) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      if (awaitingPong.has(socket)) {
        socket.terminate();
      } else {
        awaitingPong.add(socket);
        socket.ping();
      }
    }
  }, heartbeatMs);
  heartbeat.unref();
  server.once("close", () => clearInterval(heartbeat));
  server.on("connection", (socket, request) => {
    socket.on("pong", () => awaitingPong.delete(socket));
    socket.once("close", () => awaitingPong.delete(socket));
    const name = roomName(request.url)!;
    let room = rooms.get(name);
    if (!room) {
      if (rooms.size >= 32) {
        socket.close(1008, "Room limit reached");
        return;
      }
      room = { document: new DocumentReplica(), peers: new Set() };
      try {
        const snapshot = storage?.load(name);
        if (snapshot) room.document.receive(snapshot);
      } catch {
        socket.close(1011, "Could not load the document");
        return;
      }
      rooms.set(name, room);
    }

    const activeRoom = room;
    const { peers } = activeRoom;
    peers.add(socket);
    socket.once("close", () => {
      peers.delete(socket);
      if (storage && peers.size === 0) rooms.delete(name);
    });
    receiveUpdates(socket, (update) => {
      if (storage) {
        const next = new DocumentReplica();
        next.receive(activeRoom.document.changesSince());
        next.receive(update);
        const snapshot = next.changesSince();
        if (snapshot.byteLength > maxPayload) {
          socket.close(1009, "Document too large");
          return;
        }
        try {
          storage.save(name, snapshot);
        } catch {
          socket.close(1011, "Could not save the document");
          return;
        }
        activeRoom.document = next;
      } else {
        activeRoom.document.receive(update);
      }
      for (const peer of peers) {
        if (peer !== socket) send(peer, update);
      }
    });
    send(socket, activeRoom.document.changesSince());
  });
  return server;
}

/** Attach a replica to a socket. Keep the replica when reconnecting. */
export function connectDocument(
  url: string,
  document: DocumentReplica,
): WebSocket {
  const socket = new WebSocket(url, { maxPayload });
  receiveUpdates(socket, (update) => document.receive(update));

  const unsubscribe = document.onLocalUpdate((update) => send(socket, update));
  socket.once("open", () => send(socket, document.changesSince()));
  socket.once("close", unsubscribe);
  return socket;
}
