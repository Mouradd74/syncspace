import { serveDocument } from "./sync.js";

const server = serveDocument();
server.on("listening", () => {
  console.log("SyncSpace is listening on ws://127.0.0.1:8080");
});
server.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
