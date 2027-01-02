import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import WebSocket from "ws";
import { keepConnected } from "../src/reconnect.js";
import { DocumentReplica } from "../src/document.js";
import { connectDocument, serveDocument } from "../src/sync.js";

async function waitFor(check: () => boolean): Promise<void> {
  const deadline = Date.now() + 2_000;
  while (!check()) {
    assert.ok(Date.now() < deadline, "Timed out waiting for the document");
    await delay(10);
  }
}

async function testServer(t: import("node:test").TestContext): Promise<string> {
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
  return "ws://127.0.0.1:" + address.port;
}

test("clients share edits and merge changes made during a disconnect", async (t) => {
  const url = await testServer(t);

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

test("named rooms keep documents and updates separate", async (t) => {
  const url = await testServer(t);
  const notes = new DocumentReplica();
  const draft = new DocumentReplica();
  notes.text.insert(0, "notes");
  draft.text.insert(0, "draft");
  const a = connectDocument(url + "/rooms/notes", notes);
  const b = connectDocument(url + "/rooms/draft", draft);
  await Promise.all([once(a, "open"), once(b, "open")]);

  const reader = new DocumentReplica();
  connectDocument(url + "/rooms/notes", reader);
  await waitFor(() => reader.text.toString() === "notes");

  draft.text.insert(5, " update");
  notes.text.insert(5, " update");
  await waitFor(() => reader.text.toString() === "notes update");
  assert.equal(draft.text.toString(), "draft update");
});

test("automatically reconnects and sends an edit made after the socket dropped", async (t) => {
  const server = serveDocument(0);
  t.after(
    () =>
      new Promise<void>((resolve) => {
        for (const socket of server.clients) socket.terminate();
        server.close(() => resolve());
      }),
  );
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = "ws://127.0.0.1:" + address.port;

  const editor = new DocumentReplica();
  let connected = 0;
  const stop = keepConnected(url, editor, (status) => {
    if (status === "connected") connected++;
    if (status === "retrying") editor.text.insert(0, "offline edit");
  });
  t.after(stop);
  await waitFor(() => connected === 1);
  for (const socket of server.clients) socket.terminate();
  await waitFor(() => connected === 2);

  const reader = new DocumentReplica();
  connectDocument(url, reader);
  await waitFor(() => reader.text.toString() === "offline edit");
});

test("a saved room restores its document after restarting the server", async (t) => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { RoomStorage } = await import("../src/storage.js");
  const directory = await mkdtemp(join(tmpdir(), "syncspace-"));
  const storage = new RoomStorage(directory);
  const servers: ReturnType<typeof serveDocument>[] = [];
  t.after(async () => {
    for (const server of servers) {
      for (const socket of server.clients) socket.terminate();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await rm(directory, { recursive: true, force: true });
  });

  async function start(): Promise<string> {
    const server = serveDocument(0, storage);
    servers.push(server);
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    return "ws://127.0.0.1:" + address.port + "/rooms/notes";
  }

  const url = await start();
  const writer = new DocumentReplica();
  writer.text.insert(0, "saved room");
  const reader = new DocumentReplica();
  connectDocument(url, writer);
  connectDocument(url, reader);
  await waitFor(() => reader.text.toString() === "saved room");

  const first = servers.shift()!;
  for (const socket of first.clients) socket.terminate();
  await new Promise<void>((resolve) => first.close(() => resolve()));

  const restored = new DocumentReplica();
  connectDocument(await start(), restored);
  await waitFor(() => restored.text.toString() === "saved room");
});

test("drops a socket that stops acknowledging server heartbeats", async (t) => {
  const server = serveDocument(0, undefined, { heartbeatMs: 20 });
  t.after(async () => {
    for (const socket of server.clients) socket.terminate();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const socket = new WebSocket("ws://127.0.0.1:" + address.port, {
    autoPong: false,
  });
  await waitFor(() => socket.readyState === WebSocket.CLOSED);
  await waitFor(() => server.clients.size === 0);
});

test("closed persistent rooms release their slots", async (t) => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { RoomStorage } = await import("../src/storage.js");
  const directory = await mkdtemp(join(tmpdir(), "syncspace-"));
  const server = serveDocument(0, new RoomStorage(directory));
  t.after(async () => {
    for (const socket of server.clients) socket.terminate();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(directory, { recursive: true, force: true });
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");

  for (let index = 0; index < 33; index++) {
    const url = "ws://127.0.0.1:" + address.port + "/rooms/room-" + index;
    const socket = new WebSocket(url);
    await Promise.race([
      once(socket, "message"),
      once(socket, "close").then(() => assert.fail("Room was rejected")),
    ]);
    const closed = once(socket, "close");
    socket.close();
    await closed;
  }
});

test("rejects browser origins and invalid room names", async (t) => {
  const url = await testServer(t);

  const browser = new WebSocket(url, {
    headers: { Origin: "https://example.test" },
  });
  await once(browser, "error");
  assert.equal(browser.readyState, WebSocket.CLOSED);

  const invalidRoom = new WebSocket(url + "/rooms/Not_A_Room");
  await once(invalidRoom, "error");
  assert.equal(invalidRoom.readyState, WebSocket.CLOSED);
});
