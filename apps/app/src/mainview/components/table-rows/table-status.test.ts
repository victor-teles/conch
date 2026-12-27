import type { TablePage } from "@conch/rpc";

import { describe, expect, it } from "vitest";

import { tableStatus } from "./table-status";
import { FIRST_PAGE } from "./use-table-page";

const page: TablePage = {
  columns: [],
  editing: { state: "ready" },
  hasMore: true,
  offset: 1000,
  pageId: "p",
  rows: [[1], [2]],
};

const statusOf = (
  options: Partial<Parameters<typeof tableStatus>[0]>,
  shown: Partial<TablePage> | null = {}
) =>
  tableStatus({
    discard: null,
    notice: null,
    state: {
      error: null,
      page: shown && { ...page, ...shown },
      request: FIRST_PAGE,
      status: "ready",
    },
    unsaved: 0,
    ...options,
  });

describe("tableStatus", () => {
  it("names the rows on screen", () => {
    expect(statusOf({})).toBe("Rows 1,001–1,002, more below");
    expect(statusOf({}, { hasMore: false })).toBe("Rows 1,001–1,002");
    expect(statusOf({}, { rows: [] })).toBe("No rows");
    expect(statusOf({}, null)).toBe("");
  });

  it("marks a table that cannot be edited", () => {
    expect(
      statusOf({}, { editing: { reason: "no key", state: "unavailable" } })
    ).toBe("Rows 1,001–1,002, more below · read only");
  });

  it("puts a discard question before a notice, and a notice before the count", () => {
    expect(statusOf({ unsaved: 2 })).toBe("2 unsaved changes");
    expect(statusOf({ notice: "Copied value", unsaved: 2 })).toBe(
      "Copied value"
    );
    expect(
      statusOf({ discard: "leave", notice: "Copied value", unsaved: 1 })
    ).toBe("1 unsaved change. Press Esc again to discard.");
  });
});
