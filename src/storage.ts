import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export class RoomStorage {
  constructor(private readonly directory: string) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
  }

  private file(room: string): string {
    // Normal room names are validated by the server before reaching storage.
    return join(this.directory, room === "/" ? "_root.yjs" : room + ".yjs");
  }

  load(room: string): Uint8Array | undefined {
    try {
      return readFileSync(this.file(room));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      return undefined;
    }
  }

  save(room: string, state: Uint8Array): void {
    const path = this.file(room);
    const temporary = path + ".tmp";
    writeFileSync(temporary, state, { mode: 0o600 });
    renameSync(temporary, path);
  }
}
