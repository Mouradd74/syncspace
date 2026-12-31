import { createInterface } from "node:readline";
import { DocumentReplica } from "./document.js";
import { connectDocument } from "./sync.js";

const url = process.argv[2] ?? "ws://127.0.0.1:8080";
const document = new DocumentReplica();
const socket = connectDocument(url, document);
let connected = false;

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

socket.once("open", () => {
  connected = true;
  console.log("Connected. Type a line to append it, or use /quit to leave.");
  if (process.stdout.isTTY) terminal.prompt();
});

terminal.on("line", (line) => {
  if (line === "/quit") {
    terminal.close();
  } else if (connected && line) {
    document.text.insert(document.text.length, line + "\n");
  }
});

socket.once("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
socket.once("close", () => {
  connected = false;
  terminal.close();
});
terminal.once("close", () => socket.close());
