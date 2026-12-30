# SyncSpace

A collaborative text editor in progress. The first experiment asks what happens when two people add different items to the same agenda while disconnected.

## Try it

With Node.js 24.14 or later, run:

```sh
npm ci
npm test
npm run check
```

The [test](tests/document.test.ts) starts two in-memory editors from a common document. Both append at the same position. They exchange changes, and one update arrives twice. The test passes when both editors agree and each item appears exactly once.

## How it works

Each [replica](src/document.ts) owns a Yjs document. A state vector describes the edits it has already seen. Its peer uses that vector to encode the missing changes. Yjs handles merging and duplicate delivery.

This first milestone runs entirely in one process. Closing the process discards the document.

## Next milestone

Connect two separate clients over WebSockets and run the same convergence scenario after a disconnect. A browser editor, presence and durable storage are later milestones.
