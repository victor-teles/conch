import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { CardTable, TABLE_ROW_LIMIT } from "./card-table";

const columns = [
  { name: "id", typeName: "INT4" },
  { name: "email", typeName: "TEXT" },
];

describe("cardTable", () => {
  it("caps rows and says how many were shown", async () => {
    const rows = Array.from({ length: 250 }, (_, i) => [i, `u${i}@x.io`]);
    const screen = render(
      <CardTable
        formats={{}}
        result={{ columns, isTruncated: true, rowCount: 2000, rows }}
      />
    );
    await expect
      .element(screen.getByText("Showing 200 of 2,000+"))
      .toBeVisible();
    expect(screen.getByRole("row").all()).toHaveLength(TABLE_ROW_LIMIT + 1);
  });

  it("shows values as the database holds them and tells NULL from empty", () => {
    const long = { note: "a value too long for the column to show in full" };
    const screen = render(
      <CardTable
        formats={{}}
        result={{
          columns: ["zip", "big", "doc", "gone", "blank"].map((name) => ({
            name,
            typeName: "",
          })),
          isTruncated: false,
          rowCount: 1,
          rows: [["02134", "9007199254740993", long, null, ""]],
        }}
      />
    );
    const cells = screen.getByRole("cell").elements();
    expect(cells.map((cell) => cell.textContent)).toStrictEqual([
      "02134",
      "9007199254740993",
      JSON.stringify(long),
      "NULL",
      "",
    ]);
    expect(cells[2]?.getAttribute("title")).toBe(JSON.stringify(long));
  });

  it("shows both of two columns with the same name", () => {
    const screen = render(
      <CardTable
        formats={{}}
        result={{
          columns: [
            { name: "id", typeName: "INT4" },
            { name: "id", typeName: "TEXT" },
          ],
          isTruncated: false,
          rowCount: 1,
          rows: [[1, "x"]],
        }}
      />
    );
    expect(
      screen
        .getByRole("cell")
        .elements()
        .map((cell) => cell.textContent)
    ).toStrictEqual(["1", "x"]);
  });

  it("right-aligns numbers, honors a column subset and omits the summary when complete", () => {
    const screen = render(
      <CardTable
        columns={["id"]}
        formats={{}}
        result={{
          columns,
          isTruncated: false,
          rowCount: 1,
          rows: [[7, "a@x.io"]],
        }}
      />
    );
    const header = screen.getByRole("columnheader", { name: "id" });
    expect(header.element().className).toContain("text-right");
    expect(
      screen.getByRole("columnheader", { name: "email" }).query()
    ).toBeNull();
    expect(screen.getByText(/Showing/).query()).toBeNull();
  });
});
