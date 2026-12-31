import WebSocket, { WebSocketServer } from "ws";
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

/** Serve one in-memory document on the local machine. */
export function serveDocument(port = 8080): WebSocketServer {
  const document = new DocumentReplica();
  const server = new WebSocketServer({
    host: "127.0.0.1",
    port,
    maxPayload,
    // This milestone uses Node clients. A browser page cannot join the local server.
    verifyClient: ({ req }: { req: import("node:http").IncomingMessage }) =>
      req.headers.origin === undefined,
  });

  server.on("connection", (socket) => {
    receiveUpdates(socket, (update) => {
      document.receive(update);
      for (const peer of server.clients) {
        if (peer !== socket) send(peer, update);
      }
    });
    send(socket, document.changesSince());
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
