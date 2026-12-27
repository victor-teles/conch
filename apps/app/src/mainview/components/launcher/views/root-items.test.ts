import { describe, expect, it, vi } from "vitest";

import { INITIAL_STATE } from "@/components/connection-form/connection-form-state";
import {
  aiSetupCommand,
  fallbackCommands,
  rootCommands,
} from "@/components/launcher/root-commands";
import { makeBoard } from "@/test/board-fixtures";
import { makeConnection } from "@/test/connection-fixture";
import { deskApp } from "@/test/mini-app-fixtures";
import { makeRecent, makeWidget } from "@/test/widget-fixtures";

import { buildRootSections, flattenSections } from "./root-items";

const commands = rootCommands({
  addConnection: vi.fn(),
  addSample: null,
  dismiss: vi.fn(),
  exportAll: vi.fn(),
  newApp: vi.fn(),
  newBoard: vi.fn(),
  newSourceWidget: vi.fn(),
  openActivity: vi.fn(),
  openEditor: vi.fn(),
  openHistory: vi.fn(),
  openImport: vi.fn(),
  openSettings: vi.fn(),
  openThemes: vi.fn(),
  openWelcome: vi.fn(),
  revealLog: vi.fn(),
  sendFeedback: vi.fn(),
  startMode: vi.fn(),
});
const aiSetup = aiSetupCommand(vi.fn());
const connections = [
  makeConnection({ id: "a", name: "billing" }),
  makeConnection({ id: "b", name: "warehouse", pinned: true }),
];

const ids = (sections: ReturnType<typeof buildRootSections>) =>
  flattenSections(sections).map((item) => item.id);

describe("buildRootSections", () => {
  it("lists sorted connections before commands", () => {
    const sections = buildRootSections({
      aiSetup: null,
      commands,
      connections,
      query: "",
    });
    expect(sections.map((section) => section.label)).toStrictEqual([
      "Connections",
      "Commands",
    ]);
    expect(ids(sections)).toStrictEqual([
      "b",
      "a",
      "add-connection",
      "new-board",
      "new-app",
      "new-source-widget",
      "run-sql",
      "sql-editor",
      "browse-tables",
      "switch-connection",
      "history",
      "activity",
      "settings",
      "themes",
      "export-bundle",
      "import-bundle",
      "set-up",
      "send-feedback",
      "reveal-log",
      "hide",
    ]);
  });

  it("omits the connections section when there are none", () => {
    const sections = buildRootSections({
      aiSetup: null,
      commands,
      connections: [],
      query: "",
    });
    expect(sections.map((section) => section.id)).toStrictEqual(["commands"]);
  });

  it("offers questions that work without an AI provider before the rest", () => {
    const connection = makeConnection({ id: "sample-store", name: "Sample" });
    const [first] = buildRootSections({
      aiSetup,
      commands,
      connections: [connection],
      examples: { connection, questions: ["Orders by status"] },
      query: "",
    });
    expect(first).toStrictEqual({
      id: "examples",
      items: [
        {
          connection,
          id: "example-Orders by status",
          kind: "ask",
          prompt: "Orders by status",
        },
      ],
      label: "Try asking",
    });
  });

  it("filters both sections with the query", () => {
    const sections = buildRootSections({
      aiSetup,
      commands,
      connections,
      query: "bill",
    });
    expect(ids(sections)).toStrictEqual(["a"]);
  });

  it("offers AI setup when free text matches nothing", () => {
    const sections = buildRootSections({
      aiSetup,
      commands,
      connections,
      query: "revenue by month",
    });
    expect(sections).toStrictEqual([
      {
        id: "ask",
        items: [{ command: aiSetup, id: "ai-setup", kind: "command" }],
        label: "Ask",
      },
    ]);
  });

  it("returns no sections when nothing matches and AI is ready", () => {
    expect(
      buildRootSections({
        aiSetup: null,
        commands,
        connections,
        query: "zzz",
      })
    ).toStrictEqual([]);
  });

  it("puts an ask row first when a connection can answer the query", () => {
    const sections = buildRootSections({
      aiSetup: null,
      askWith: connections[0],
      commands,
      connections,
      query: "  revenue by region ",
    });
    expect(sections[0]?.label).toBe("Ask");
    expect(flattenSections(sections)[0]).toStrictEqual({
      connection: connections[0],
      id: "ask",
      kind: "ask",
      prompt: "revenue by region",
    });
  });

  it("keeps matches after the ask row", () => {
    const sections = buildRootSections({
      aiSetup: null,
      askWith: connections[0],
      commands,
      connections,
      query: "billing",
    });
    expect(ids(sections)).toStrictEqual(["ask", "build-app", "a"]);
  });

  it("asks without offering to build an app when apps are not offered", () => {
    const sections = buildRootSections({
      aiSetup: null,
      askWith: connections[0],
      commands,
      connections,
      offerBuildApp: false,
      query: "billing",
    });
    expect(ids(sections)).toStrictEqual(["ask", "a"]);
  });

  it("offers no ask row for an empty query", () => {
    const sections = buildRootSections({
      aiSetup: null,
      askWith: connections[0],
      commands,
      connections,
      query: "  ",
    });
    expect(ids(sections)).not.toContain("ask");
  });

  it("leads with recent asks, then widgets, on an empty query", () => {
    const recents = Array.from({ length: 7 }, (_, index) =>
      makeRecent({ id: `r${index}`, prompt: `question ${index}` })
    );
    const sections = buildRootSections({
      aiSetup: null,
      commands,
      connections,
      query: "",
      recents,
      widgets: [makeWidget()],
    });
    expect(sections.map((section) => section.id)).toStrictEqual([
      "recent",
      "widgets",
      "connections",
      "commands",
    ]);
    expect(sections[0]?.items).toHaveLength(5);
    expect(sections[1]?.items[0]?.id).toBe("widget-w-revenue");
  });

  it("hides recents while typing and puts widget matches after the ask row", () => {
    const sections = buildRootSections({
      aiSetup: null,
      askWith: connections[0],
      commands,
      connections,
      query: "revenue",
      recents: [makeRecent()],
      widgets: [makeWidget()],
    });
    expect(ids(sections)).toStrictEqual([
      "ask",
      "build-app",
      "widget-w-revenue",
    ]);
  });

  it("counts a widget match so AI setup isn't offered", () => {
    const sections = buildRootSections({
      aiSetup,
      commands,
      connections,
      query: "revenue",
      widgets: [makeWidget()],
    });
    expect(ids(sections)).toStrictEqual(["widget-w-revenue"]);
  });
});

const sectionIds = (sections: ReturnType<typeof buildRootSections>) =>
  sections.map((section) => section.id);

describe("lookup rows", () => {
  const db = makeConnection({ id: "db", name: "db" });
  const UUID = {
    kind: "uuid",
    value: "3f2a1b4c-9d8e-4f7a-b6c5-d4e3f2a1c91e",
  } as const;
  const ID = { kind: "integer", value: "42" } as const;
  const build = (overrides: Partial<Parameters<typeof buildRootSections>[0]>) =>
    buildRootSections({
      aiSetup: null,
      askWith: db,
      commands,
      connections: [],
      lookupWith: db,
      query: "",
      ...overrides,
    });

  it.each([
    ["a UUID before the Ask row", UUID.value, UUID, ["lookup", "ask"]],
    ["an id after the Ask row", "42", ID, ["ask", "lookup"]],
  ])("places %s", (_label, query, lookup, order) => {
    expect(sectionIds(build({ lookup, query }))).toStrictEqual(order);
  });

  it("keeps the lookup next to the AI setup row when nothing else matched", () => {
    const sections = build({
      aiSetup,
      askWith: null,
      lookup: UUID,
      query: UUID.value,
    });
    expect(sectionIds(sections)).toStrictEqual(["lookup", "ask"]);
    expect(ids(sections)).toStrictEqual(["lookup", "ai-setup"]);
  });

  it("needs a SQL connection to look anything up", () => {
    expect(
      sectionIds(build({ lookup: UUID, lookupWith: null, query: UUID.value }))
    ).toStrictEqual(["ask"]);
  });

  it("offers the clipboard above Recent only while the query is empty", () => {
    const recents = [makeRecent({ id: "r1" })];
    expect(sectionIds(build({ offer: UUID, recents }))).toStrictEqual([
      "clipboard",
      "recent",
      "commands",
    ]);
    expect(flattenSections(build({ offer: UUID, recents }))[0]).toMatchObject({
      kind: "lookup",
      origin: "clipboard",
      value: UUID,
    });
    expect(
      sectionIds(build({ offer: UUID, query: "rev", recents }))
    ).not.toContain("clipboard");
  });
});

describe("typed results", () => {
  const weakWidget = makeWidget({
    id: "w-bookings",
    name: "Bookings and refunds daily",
    prompt: "bookings",
  });

  it("ranks every kind in one Results list, best match first", () => {
    const sections = buildRootSections({
      aiSetup: null,
      commands,
      connections,
      query: "board",
      widgets: [weakWidget],
    });
    expect(sectionIds(sections)).toStrictEqual(["results"]);
    expect(sections[0]?.label).toBe("Results");
    const order = ids(sections);
    expect(order.indexOf("new-board")).toBeLessThan(
      order.indexOf("widget-w-bookings")
    );
  });

  it("keeps the Ask row ahead of the results and the fallbacks last", () => {
    const fallbacks = fallbackCommands("billing", {
      findTable: vi.fn(),
      searchHistory: vi.fn(),
    });
    const sections = buildRootSections({
      aiSetup: null,
      askWith: connections[0],
      commands,
      connections,
      fallbacks,
      query: "billing",
    });
    expect(sectionIds(sections)).toStrictEqual(["ask", "results", "fallbacks"]);
    expect(sections[2]?.label).toBe("Use “billing” with…");
    expect(ids(sections)).toStrictEqual([
      "ask",
      "build-app",
      "a",
      "fallback-history",
      "fallback-table",
    ]);
  });

  it("never dead-ends: nothing matched still offers the fallbacks", () => {
    const fallbacks = fallbackCommands("zzz", {
      findTable: null,
      searchHistory: vi.fn(),
    });
    const setup = buildRootSections({
      aiSetup,
      commands,
      connections,
      fallbacks,
      query: "zzz",
    });
    expect(ids(setup)).toStrictEqual(["ai-setup", "fallback-history"]);
    const ready = buildRootSections({
      aiSetup: null,
      askWith: connections[0],
      commands,
      connections,
      fallbacks,
      query: "zzz",
    });
    expect(ids(ready)).toStrictEqual(["ask", "build-app", "fallback-history"]);
  });

  it("matches boards by fuzzy name", () => {
    const sections = buildRootSections({
      aiSetup: null,
      boards: [
        {
          createdAt: "2026-11-01T00:00:00.000Z",
          id: "ops",
          name: "Morning ops",
          refresh: "off",
          sharedValues: {},
          tiles: [],
          updatedAt: "2026-11-01T00:00:00.000Z",
        },
      ],
      commands,
      connections,
      query: "mops",
    });
    expect(ids(sections)).toContain("board-ops");
  });
});

describe("connection drafts", () => {
  const draft = { ...INITIAL_STATE, host: "db.internal", name: "" };

  it("leads the resting root with the draft", () => {
    const sections = buildRootSections({
      aiSetup: null,
      commands,
      connections,
      draft,
      query: "",
    });
    expect(sections[0]).toStrictEqual({
      id: "drafts",
      items: [{ draft, id: "draft-connection", kind: "draft" }],
      label: "Drafts",
    });
  });

  it("ranks the draft among the results while typing, never above Ask", () => {
    const sections = buildRootSections({
      aiSetup: null,
      askWith: connections[0],
      commands,
      connections,
      draft,
      query: "internal",
    });
    expect(ids(sections)).toStrictEqual([
      "ask",
      "build-app",
      "draft-connection",
    ]);
  });

  it("does not count the draft as a match that hides AI setup", () => {
    const sections = buildRootSections({
      aiSetup,
      commands,
      connections,
      draft,
      query: "internal",
    });
    expect(ids(sections)).toStrictEqual(["ai-setup", "draft-connection"]);
  });
});

describe("apps in the root", () => {
  const app = deskApp();

  it("lists apps between widgets and boards while the field is empty", () => {
    const sections = buildRootSections({
      aiSetup: null,
      apps: [app],
      boards: [makeBoard()],
      commands: [],
      connections: [],
      query: "",
      widgets: [makeWidget()],
    });
    expect(sections.map((section) => section.id)).toStrictEqual([
      "widgets",
      "apps",
      "boards",
    ]);
    expect(sections[1]?.items).toStrictEqual([
      { app, id: "app-app-desk", kind: "mini-app" },
    ]);
  });

  it("offers to build an app right after Ask, and ranks apps by name", () => {
    const connection = makeConnection();
    const sections = buildRootSections({
      aiSetup: null,
      apps: [app],
      askWith: connection,
      commands: [],
      connections: [],
      query: "refund",
    });
    expect(sections[0]?.items.map((item) => item.kind)).toStrictEqual([
      "ask",
      "build-app",
    ]);
    expect(sections[1]?.items.map((item) => item.id)).toStrictEqual([
      "app-app-desk",
    ]);
  });
});
