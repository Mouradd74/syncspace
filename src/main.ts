import { serveDocument } from "./sync.js";

import { RoomStorage } from "./storage.js";

const dataDirectory = process.env.SYNCSPACE_DATA_DIR;
const server = serveDocument(
  8080,
  dataDirectory ? new RoomStorage(dataDirectory) : undefined,
);
server.on("listening", () => {
  console.log("SyncSpace is listening on ws://127.0.0.1:8080");
});
server.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
