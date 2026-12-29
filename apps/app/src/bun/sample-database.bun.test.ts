// bun:sqlite only exists in bun: `bun run test:bun` in apps/app.
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { buildSampleData } from "./sample-data.ts";
import { writeSampleDatabase } from "./sample-database.ts";

const NOW = new Date("2026-12-29T10:00:00.000Z");

describe("writeSampleDatabase", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), "conch-sample-"));
  });

  afterEach(() => {
    rmSync(dir, { force: true, recursive: true });
  });

  // Windows refuses the rename while anything still holds the draft open.
  it("leaves one finished file with every row", () => {
    const file = path.join(dir, "sample", "store.sqlite");
    const data = buildSampleData(NOW);
    writeSampleDatabase(file, data);
    expect(readdirSync(path.dirname(file))).toEqual(["store.sqlite"]);
    const db = new Database(file, { readonly: true });
    const count = db.prepare("SELECT COUNT(*) AS n FROM order_items");
    expect(count.get()).toEqual({ n: data.orderItems.length });
    count.finalize();
    db.close(true);
  });

  it("replaces a draft that a crash left behind", async () => {
    const file = path.join(dir, "store.sqlite");
    await Bun.write(`${file}.tmp`, "half a file");
    writeSampleDatabase(file, buildSampleData(NOW));
    expect(readdirSync(dir)).toEqual(["store.sqlite"]);
  });
});
