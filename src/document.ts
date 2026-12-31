import * as Y from "yjs";

/** One editor's in-memory copy of a shared plain-text document. */
export class DocumentReplica {
  readonly #remote = Symbol("remote update");
  readonly #doc = new Y.Doc();
  readonly text = this.#doc.getText("body");

  stateVector(): Uint8Array {
    return Y.encodeStateVector(this.#doc);
  }

  changesSince(peerState?: Uint8Array): Uint8Array {
    return Y.encodeStateAsUpdate(this.#doc, peerState);
  }

  onLocalUpdate(listener: (update: Uint8Array) => void): () => void {
    const forward = (update: Uint8Array, origin: unknown) => {
      if (origin !== this.#remote) listener(update);
    };
    this.#doc.on("update", forward);
    return () => this.#doc.off("update", forward);
  }

  receive(update: Uint8Array): void {
    Y.applyUpdate(this.#doc, update, this.#remote);
  }
}
