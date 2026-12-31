import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { DocumentReplica } from "../src/document.js";
import { connectDocument, serveDocument } from "../src/sync.js";

async function waitFor(check: () => boolean): Promise<void> {
  const deadline = Date.now() + 2_000;
  while (!check()) {
    assert.ok(Date.now() < deadline, "Timed out waiting for the document");
    await delay(10);
  }
}

test("clients share edits and merge changes made during a disconnect", async (t) => {
  const server = serveDocument(0);
  t.after(async () => {
    for (const socket of server.clients) socket.terminate();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = "ws://127.0.0.1:" + address.port;

  const alice = new DocumentReplica();
  alice.text.insert(0, "Agenda\n");
  const first = connectDocument(url, alice);
  await once(first, "open");

  const bob = new DocumentReplica();
  const second = connectDocument(url, bob);
  await waitFor(() => bob.text.toString() === "Agenda\n");

  alice.text.insert(alice.text.length, "Design\n");
  await waitFor(() => bob.text.toString() === "Agenda\nDesign\n");

  second.close();
  await once(second, "close");
  bob.text.insert(bob.text.length, "Testing\n");
  alice.text.insert(alice.text.length, "Planning\n");
  connectDocument(url, bob);

  const merged = /^Agenda\nDesign\n(?:Testing\nPlanning|Planning\nTesting)\n$/;
  await waitFor(
    () =>
      merged.test(alice.text.toString()) &&
      alice.text.toString() === bob.text.toString(),
  );
});
