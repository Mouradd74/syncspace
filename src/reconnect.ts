import type WebSocket from "ws";
import type { DocumentReplica } from "./document.js";
import { connectDocument } from "./sync.js";

type Status = "connected" | "retrying" | "closed";

/** Reconnect with the same in-memory document after a dropped connection. */
export function keepConnected(
  url: string,
  document: DocumentReplica,
  onStatus: (status: Status) => void,
): () => void {
  let stopped = false;
  let retries = 0;
  let socket: WebSocket;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function connect(): void {
    socket = connectDocument(url, document);
    socket.once("open", () => {
      retries = 0;
      onStatus("connected");
    });
    socket.once("close", (code) => {
      if (stopped) return;
      if (code !== 1006 || retries >= 5) {
        stopped = true;
        onStatus("closed");
        return;
      }
      const delay = 250 * 2 ** retries++;
      onStatus("retrying");
      timer = setTimeout(connect, delay);
    });
  }

  connect();
  return () => {
    stopped = true;
    clearTimeout(timer);
    socket.close();
  };
}
