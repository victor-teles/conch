import { describe, expect, it, vi } from "vitest";

import { createOpenFiles } from "./open-files.ts";

const creator = () =>
  vi.fn(async () => {
    await Promise.resolve();
    return {};
  });

describe("createOpenFiles", () => {
  it("shares the instance that holds a file on Windows", async () => {
    const files = createOpenFiles("win32");
    const create = creator();
    const first = await files.open("C:\\data\\shop.duckdb", create);
    await expect(files.open("c:/data/SHOP.duckdb", create)).resolves.toBe(
      first
    );
    expect(create).toHaveBeenCalledOnce();
  });

  it("opens each file on its own", async () => {
    const files = createOpenFiles("win32");
    const create = creator();
    const first = await files.open("C:\\data\\a.duckdb", create);
    await expect(
      files.open("\\\\nas\\data\\a.duckdb", create)
    ).resolves.not.toBe(first);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("tries again after a file failed to open", async () => {
    const files = createOpenFiles("win32");
    const locked = new Error("in use");
    await expect(
      files.open("C:\\a.duckdb", vi.fn().mockRejectedValue(locked))
    ).rejects.toBe(locked);
    await expect(files.open("C:\\a.duckdb", creator())).resolves.toStrictEqual(
      {}
    );
  });

  it("opens the file every time elsewhere", async () => {
    const files = createOpenFiles("darwin");
    const create = creator();
    const first = await files.open("/data/a.duckdb", create);
    await expect(files.open("/data/a.duckdb", create)).resolves.not.toBe(first);
    expect(create).toHaveBeenCalledTimes(2);
  });
});
