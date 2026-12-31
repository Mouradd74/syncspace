import WebSocket from "ws";
import { serveDocument } from "./sync.js";
import { RoomStorage } from "./storage.js";

const requestedPort = process.env.SYNCSPACE_PORT ?? "8080";
const port = Number(requestedPort);
if (!/^\d+$/.test(requestedPort) || port > 65535) {
  console.error("SYNCSPACE_PORT must be between 0 and 65535.");
  process.exit(1);
}

const dataDirectory = process.env.SYNCSPACE_DATA_DIR;
const server = serveDocument(
  port,
  dataDirectory ? new RoomStorage(dataDirectory) : undefined,
  { host: process.env.SYNCSPACE_HOST },
);
server.on("listening", () => {
  const address = server.address();
  if (address && typeof address !== "string") {
    console.log(
      "SyncSpace is listening on ws://" + address.address + ":" + address.port,
    );
  }
});
server.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});

function shutdown(): void {
  server.close();
  for (const socket of server.clients) {
    if (socket.readyState === WebSocket.OPEN)
      socket.close(1001, "Server shutting down");
  }
  // Give clients a short chance to finish the closing handshake.
  setTimeout(() => {
    for (const socket of server.clients) socket.terminate();
  }, 1000).unref();
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
