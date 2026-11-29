import type { Pool } from "@conch/core";

import { ASK_MAX_ROWS } from "@conch/agent";
import { getDriver } from "@conch/drivers";
import { Database } from "bun:sqlite";
import { rmSync } from "node:fs";
import path from "node:path";

import type { EvalDatabaseName } from "./eval-case.ts";
import type { SeedTable } from "./messy-schema.ts";
import type { CaseTarget } from "./run-case.ts";

import { buildSampleData } from "../../src/bun/sample-data.ts";
import { writeSampleDatabase } from "../../src/bun/sample-database.ts";
import { EVAL_NOW } from "./eval-case.ts";
import { buildMessyData, MESSY_SCHEMA } from "./messy-schema.ts";

export interface EvalDatabase extends CaseTarget {
  pool: Pool;
}

const LABELS: Record<EvalDatabaseName, string> = {
  messy: "Product",
  store: "Sample Store",
};

const insertTable = (db: Database, seed: SeedTable): void => {
  const marks = seed.columns.map(() => "?").join(", ");
  const insert = db.prepare(
    `INSERT INTO ${seed.name} (${seed.columns.join(", ")}) VALUES (${marks})`
  );
  for (const row of seed.rows) {
    insert.run(...row);
  }
};

const writeMessyDatabase = (filePath: string): void => {
  rmSync(filePath, { force: true });
  const db = new Database(filePath, { create: true, readwrite: true });
  try {
    for (const statement of MESSY_SCHEMA) {
      db.run(statement);
    }
    const tables = buildMessyData(EVAL_NOW);
    db.transaction(() => {
      for (const seed of tables) {
        insertTable(db, seed);
      }
    })();
  } finally {
    db.close();
  }
};

const readOnlyRunner =
  (pool: Pool): CaseTarget["execute"] =>
  async (sql, signal, params) => {
    const result = await pool.execute(
      sql,
      ASK_MAX_ROWS,
      "main",
      signal,
      params ? { params, readOnly: true } : { readOnly: true }
    );
    if (result.resultType !== "tabular") {
      throw new Error("SQLite returned a non-tabular result.");
    }
    return result;
  };

const writeDatabase = (name: EvalDatabaseName, filePath: string): void => {
  if (name === "store") {
    writeSampleDatabase(filePath, buildSampleData(EVAL_NOW));
  } else {
    writeMessyDatabase(filePath);
  }
};

export const openEvalDatabase = async (
  name: EvalDatabaseName,
  directory: string
): Promise<EvalDatabase> => {
  const filePath = path.join(directory, `${name}.sqlite`);
  writeDatabase(name, filePath);
  const pool = await getDriver("sqlite").connect(`eval-${name}`, {
    database: filePath,
    host: "",
    password: "",
    port: 0,
    type: "sqlite",
    username: "",
  });
  return {
    database: name,
    execute: readOnlyRunner(pool),
    label: LABELS[name],
    pool,
    schema: await pool.fetchSchema("main"),
  };
};
