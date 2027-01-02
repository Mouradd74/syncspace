# SyncSpace

SyncSpace is a collaborative plain-text editor in progress. Two clients can edit the same document independently and merge their changes when they connect again.

## Setup

Use Node.js 24.14 or later.

```sh
npm ci
npm run check
npm test
```

Run the local WebSocket server with `npm start`. It listens at `ws://127.0.0.1:8080`. The [integration test](tests/sync.test.ts) is a runnable demo with two Node clients. It starts a server on an available port, sends a live edit, disconnects one client, and checks that both clients agree after reconnecting.

```sh
node --import tsx --test tests/sync.test.ts
```

## How it works

- [DocumentReplica](src/document.ts) wraps Yjs text. State vectors let peers encode just the changes another replica is missing. Local-edit listeners let a transport forward changes without echoing received updates.
- The [WebSocket transport](src/sync.ts) keeps one replica per room on the server and sends binary Yjs updates to connected peers. On connection, the client and server exchange their full encoded state. This keeps the first protocol simple and lets an existing client upload edits made while offline. The caller reconnects using the same replica.
- The [replica tests](tests/document.test.ts) check offline convergence, duplicate delivery and listener cleanup. The network test verifies the reconnect path over real sockets.

## Current limits

Clients sharing an address such as `ws://127.0.0.1:8080/rooms/notes` share a document. Room names use 1–40 lowercase ASCII letters, digits or hyphens. The root address still opens the original default document.

The server holds up to 32 rooms per process. With file storage enabled it frees a room slot when the last client leaves and reloads the saved snapshot on the next connection. In-memory rooms are retained until the server restarts. To save each room locally, dedicate a directory to a single SyncSpace server.

```sh
SYNCSPACE_DATA_DIR=var/rooms npm start
```

A saved update is written to a temporary file and then renamed over the room snapshot before broadcasting. Reopening the same room after a graceful restart restores its text. This storage mode is intended for small, local documents. It writes the full encoded document per update and does not provide power-loss durability. Each binary message is limited to 1 MiB, so full-state exchange is intended for small documents. The server rejects browser origins and room names outside the lowercase ASCII format for this Node-client milestone. Access is open to local processes. These boundaries are covered by the network test suite so the future browser milestone has an explicit protocol change to make.

## Next milestone

Add a browser editor and connection status. Presence and multi-server deployment are later milestones.

GitHub Actions runs the type, formatting and test checks on Node 24 for pushes and pull requests. The WebSocket tests use a temporary loopback port and require no external service.

## Try it from two terminals

Start the server with `npm start`. In two other terminals run `npm run client -- ws://127.0.0.1:8080/rooms/notes`. Once both show **Connected**, type a line and press Enter. Both terminals print the updated shared text. Enter `/quit` to leave.

After an unexpected disconnect, the terminal client retries up to five times with increasing delays and keeps edits in memory. When it reconnects it sends those edits with the same Yjs replica. Use /quit to stop the retries.

Set `SYNCSPACE_PORT` to run the server on a different loopback port. Port 0 asks the operating system to pick a free port and the server prints the address. Ctrl+C closes the listener and asks connected clients to disconnect.

The server pings open connections every 30 seconds. If a client misses a reply by the next check, the server removes the stale socket so it stops receiving room updates.

## Run the server in Docker

```sh
docker build -t syncspace-local .
docker run --rm -p 127.0.0.1:8080:8080 syncspace-local
```

The container listens on its own network interface and the published port is bound to the host loopback address. It runs the compiled JavaScript as a non-root user. Start terminal clients on the host as usual. This example keeps rooms in memory.
