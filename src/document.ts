import * as Y from "yjs";

/** One editor's in-memory copy of a shared plain-text document. */
export class DocumentReplica {
  readonly #doc = new Y.Doc();
  readonly text = this.#doc.getText("body");

  stateVector(): Uint8Array {
    return Y.encodeStateVector(this.#doc);
  }

  changesSince(peerState: Uint8Array): Uint8Array {
    return Y.encodeStateAsUpdate(this.#doc, peerState);
  }

  receive(update: Uint8Array): void {
    Y.applyUpdate(this.#doc, update);
  }
}
