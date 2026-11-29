import type { SchemaInfo, TabularResult } from "@conch/core";
import type { AskEvent } from "@conch/rpc";

import { simulateReadableStream } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AskContext } from "./ask-context.ts";
import type { AskPorts } from "./ask.ts";
import type { ValueHints } from "./value-candidates.ts";

import { CONTEXT_BUDGET_MS, contextSystemPrompt } from "./ask-context.ts";
import { runAsk } from "./ask.ts";
import { mongoEngine } from "./mongo-engine.ts";
import { sqlEngine } from "./sql-engine.ts";
import { column, table } from "./test-fixtures.ts";

const usage = {
  inputTokens: {
    cacheRead: undefined,
    cacheWrite: undefined,
    noCache: 1,
    total: 1,
  },
  outputTokens: { reasoning: undefined, text: 1, total: 1 },
};
const finishReason = { raw: undefined, unified: "stop" as const };

type StreamResult = Awaited<
  ReturnType<MockLanguageModelV3["doStream"]>
>["stream"];
type StreamChunk =
  StreamResult extends ReadableStream<infer Part> ? Part : never;

const sqlModel = (sql = "select count(*) as n from orders") =>
  new MockLanguageModelV3({
    doGenerate: {
      content: [{ text: "null", type: "text" }],
      finishReason,
      usage,
      warnings: [],
    },
    doStream: vi.fn().mockImplementation(() => ({
      stream: simulateReadableStream<StreamChunk>({
        chunkDelayInMs: null,
        chunks: [
          { id: "t", type: "text-start" },
          { delta: sql, id: "t", type: "text-delta" },
          { id: "t", type: "text-end" },
          { finishReason, type: "finish", usage },
        ],
      }),
    })),
  });

const ordersSchema: SchemaInfo = {
  schemas: [
    {
      name: "public",
      tables: [
        table("orders", [], 100, [
          column("id", "integer"),
          column("status"),
          column("amount_cents", "integer"),
        ]),
      ],
      views: [],
    },
  ],
};

const countResult = (): TabularResult => ({
  columns: [{ name: "n", typeName: "INTEGER" }],
  executionTimeMs: 0,
  isTruncated: false,
  resultType: "tabular",
  rowCount: 1,
  rows: [[3]],
});

const makePorts = (
  model: MockLanguageModelV3,
  overrides: Partial<AskPorts> = {}
): AskPorts => ({
  connectionLabel: "shop",
  engine: sqlEngine("postgresql"),
  execute: vi.fn<AskPorts["execute"]>().mockResolvedValue(countResult()),
  loadSchema: vi.fn<AskPorts["loadSchema"]>().mockResolvedValue(ordersSchema),
  model,
  now: () => new Date("2026-11-18T12:00:00Z"),
  redact: { customPatterns: [], enabled: false },
  ...overrides,
});

const collect = async (ports: AskPorts, question = "paid orders") => {
  const events: AskEvent[] = [];
  for await (const event of runAsk(
    question,
    ports,
    new AbortController().signal
  )) {
    events.push(event);
  }
  return events;
};

const STREAM_FLUSH_MS = 100;

const firstDelta = async (ports: AskPorts): Promise<AskEvent | undefined> => {
  for await (const event of runAsk(
    "paid orders",
    ports,
    new AbortController().signal
  )) {
    if (event.type === "sqlDelta" || event.type === "error") {
      return event;
    }
  }
  return undefined;
};

const systemPromptOf = (model: MockLanguageModelV3): string => {
  const [first] = model.doStreamCalls[0]?.prompt ?? [];
  return first?.role === "system" ? first.content : "";
};

const SAVED = [
  {
    sql: "SELECT count(*) FROM orders WHERE status = 'paid'",
    title: "Paid orders",
  },
  { sql: "SELECT 1", title: "Warehouse stock" },
];

describe("ask context", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("puts notes and examples after the schema, in that order", async () => {
    const model = sqlModel();
    await collect(
      makePorts(model, {
        loadExamples: () => Promise.resolve(SAVED),
        notes: "revenue = paid orders\norders.status: paid, refunded",
      })
    );
    const system = systemPromptOf(model);
    const schemaAt = system.indexOf("Table: orders");
    const notesAt = system.indexOf("Notes from the database owner");
    const examplesAt = system.indexOf("Queries the owner saved");

    expect(schemaAt).toBeGreaterThan(system.indexOf("Rules:"));
    expect(notesAt).toBeGreaterThan(schemaAt);
    expect(examplesAt).toBeGreaterThan(notesAt);
  });

  it("sends the notes as written and only the examples that match", async () => {
    const model = sqlModel();
    await collect(
      makePorts(model, {
        loadExamples: () => Promise.resolve(SAVED),
        notes: "revenue = paid orders\norders.status: paid, refunded",
      })
    );
    const system = systemPromptOf(model);

    expect(system).toContain(
      "revenue = paid orders\norders.status: paid, refunded"
    );
    expect(system).toContain(
      "-- Paid orders\nSELECT count(*) FROM orders WHERE status = 'paid'"
    );
    expect(system).toContain("{{name}} marks a value the owner fills in");
    expect(system).not.toContain("Warehouse stock");
  });

  it("leaves notes and examples out when the ports have none", async () => {
    const model = sqlModel();
    await collect(makePorts(model));
    const system = systemPromptOf(model);
    expect(system).not.toContain("Notes from the database owner");
    expect(system).not.toContain("Queries the owner saved");
  });

  it("asks for values of the category columns and renders them", async () => {
    const model = sqlModel();
    const loadValueHints = vi
      .fn<NonNullable<AskPorts["loadValueHints"]>>()
      .mockResolvedValue(new Map([["public.orders.status", ["paid", "void"]]]));
    await collect(makePorts(model, { loadValueHints }));

    expect(loadValueHints.mock.calls[0]?.[0]).toStrictEqual([
      { column: "status", schema: "public", table: "orders" },
    ]);
    expect(systemPromptOf(model)).toContain(
      "  status (text, NOT NULL) values: paid, void"
    );
  });

  it("does not wait for value hints past the budget", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const model = sqlModel();
    const hang = () => Promise.withResolvers<ValueHints>().promise;
    const pending = firstDelta(makePorts(model, { loadValueHints: hang }));
    await vi.advanceTimersByTimeAsync(CONTEXT_BUDGET_MS - 1);
    expect(model.doStreamCalls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(model.doStreamCalls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(STREAM_FLUSH_MS);

    await expect(pending).resolves.toMatchObject({ type: "sqlDelta" });
    expect(systemPromptOf(model)).not.toContain("values:");
  });

  it("asks without context when a context port fails", async () => {
    const model = sqlModel();
    const events = await collect(
      makePorts(model, {
        loadExamples: () => Promise.reject(new Error("store locked")),
        loadValueHints: () => Promise.reject(new Error("permission denied")),
      })
    );
    expect(events.at(-1)).toStrictEqual({ type: "done" });
    expect(systemPromptOf(model)).toContain("Table: orders");
  });

  it("redacts notes and examples when redaction is on", async () => {
    const model = sqlModel();
    await collect(
      makePorts(model, {
        loadExamples: () =>
          Promise.resolve([
            {
              sql: "SELECT * FROM orders WHERE email = 'vip@example.com'",
              title: "Paid orders",
            },
          ]),
        notes: "Ask billing@example.com about refunds.",
        redact: { customPatterns: [], enabled: true },
      })
    );
    expect(systemPromptOf(model)).not.toContain("@example.com");
  });

  it("sends notes but never examples or values to a MongoDB ask", async () => {
    const model = sqlModel('{"collection": "orders", "pipeline": []}');
    const loadValueHints = vi.fn<NonNullable<AskPorts["loadValueHints"]>>();
    const loadExamples = vi.fn<NonNullable<AskPorts["loadExamples"]>>();
    await collect(
      makePorts(model, {
        engine: mongoEngine,
        loadExamples,
        loadValueHints,
        notes: "orders.status is text",
      })
    );
    expect(systemPromptOf(model)).toContain("orders.status is text");
    expect(loadValueHints).not.toHaveBeenCalled();
    expect(loadExamples).not.toHaveBeenCalled();
  });
});

describe("contextSystemPrompt", () => {
  const ports = makePorts(sqlModel());
  const context: AskContext = {
    examples: [{ sql: "SELECT 1 FROM orders", title: "Example query" }],
    notes: "orders are checkouts",
    omittedTables: 0,
    schema: {
      schemas: [
        {
          name: "public",
          tables: [
            {
              ...table("orders", [], null, [
                { ...column("status"), comment: "order state" },
              ]),
            },
          ],
          views: [],
        },
      ],
    },
    valueHints: new Map([["public.orders.status", ["paid"]]]),
  };
  const full = contextSystemPrompt(ports, context);

  it("keeps everything under the limit", () => {
    expect(full).toContain("-- Example query");
    expect(full).toContain("values: paid");
    expect(full).toContain("-- order state");
  });

  const withoutExamples = contextSystemPrompt(ports, context, full.length - 1);
  const withoutValues = contextSystemPrompt(
    ports,
    context,
    withoutExamples.length - 1
  );

  it("drops examples first", () => {
    expect(withoutExamples).not.toContain("-- Example query");
    expect(withoutExamples).toContain("values: paid");
  });

  it("drops value hints next", () => {
    expect(withoutValues).not.toContain("values: paid");
    expect(withoutValues).toContain("-- order state");
  });

  it("drops comments last and always keeps the notes", () => {
    const bare = contextSystemPrompt(ports, context, withoutValues.length - 1);
    expect(bare).not.toContain("-- order state");
    expect(bare).toContain("orders are checkouts");
  });
});
