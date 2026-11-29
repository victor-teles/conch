import { describe, expect, it } from "vitest";

import { MESSY_COMMENTS, withMessyComments } from "./messy-context.ts";

describe("withMessyComments", () => {
  it("adds the table and column comments to the messy schema", () => {
    const schema = withMessyComments({
      schemas: [
        {
          name: "main",
          tables: [
            {
              columns: [
                {
                  dataType: "INTEGER",
                  defaultValue: null,
                  isNullable: false,
                  isPrimaryKey: false,
                  name: "status",
                },
              ],
              foreignKeys: [],
              indexes: [],
              name: "usr",
              rowEstimate: null,
            },
          ],
          views: [],
        },
      ],
    });
    const [usr] = schema.schemas[0]?.tables ?? [];
    expect(usr?.comment).toBe(MESSY_COMMENTS.usr?.table);
    expect(usr?.columns[0]?.comment).toBe(
      "1 invited, 2 active, 3 suspended, 4 closed"
    );
  });
});
