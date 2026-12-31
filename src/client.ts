import { createInterface } from "node:readline";
import { DocumentReplica } from "./document.js";
import { keepConnected } from "./reconnect.js";

const url = process.argv[2] ?? "ws://127.0.0.1:8080";
const document = new DocumentReplica();

const terminal = createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: Boolean(process.stdout.isTTY),
});

document.text.observe(() => {
  process.stdout.write("\nDocument\n" + document.text.toString() + "\n");
  if (process.stdout.isTTY) terminal.prompt(true);
});
terminal.setPrompt("syncspace> ");

const stop = keepConnected(url, document, (status) => {
  if (status === "closed") {
    console.error("Connection closed.");
    terminal.close();
    return;
  }
  if (status === "retrying") {
    console.log(
      "Disconnected. You can keep typing while SyncSpace reconnects.",
    );
  } else {
    console.log("Connected. Type a line to append it, or use /quit to leave.");
  }
  if (process.stdout.isTTY) terminal.prompt();
});

terminal.on("line", (line) => {
  if (line === "/quit") {
    terminal.close();
  } else if (line) {
    document.text.insert(document.text.length, line + "\n");
  }
});
terminal.once("close", stop);
