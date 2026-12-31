import assert from "node:assert/strict";
import test from "node:test";
import { DocumentReplica } from "../src/document.js";

test("offline edits at the same position converge even after duplicate delivery", () => {
  const left = new DocumentReplica();
  const right = new DocumentReplica();
  left.text.insert(0, "Agenda\n");
  right.receive(left.changesSince(right.stateVector()));

  // Neither editor has seen the other's new item.
  left.text.insert(left.text.length, "Design\n");
  right.text.insert(right.text.length, "Testing\n");

  const toRight = left.changesSince(right.stateVector());
  const toLeft = right.changesSince(left.stateVector());
  left.receive(toLeft);
  right.receive(toRight);
  right.receive(toRight);

  const merged = left.text.toString();
  assert.equal(right.text.toString(), merged);
  // Concurrent insert ordering is decided by Yjs, not by arrival order.
  assert.match(merged, /^Agenda\n(?:Design\nTesting|Testing\nDesign)\n$/);
});

test("only local edits notify the transport, and listeners can unsubscribe", () => {
  const editor = new DocumentReplica();
  const peer = new DocumentReplica();
  const sent: Uint8Array[] = [];
  const unsubscribe = editor.onLocalUpdate((update) => sent.push(update));

  peer.text.insert(0, "hello");
  editor.receive(peer.changesSince());
  assert.equal(editor.text.toString(), "hello");
  assert.equal(sent.length, 0);

  editor.text.insert(5, " world");
  assert.equal(sent.length, 1);
  peer.receive(sent[0]!);
  assert.equal(peer.text.toString(), "hello world");

  unsubscribe();
  editor.text.insert(11, "!");
  assert.equal(sent.length, 1);
});
