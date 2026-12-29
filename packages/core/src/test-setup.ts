import { vi } from "vitest";

import type * as Dpapi from "./dpapi.ts";

const copyOf = (bytes: Uint8Array): Uint8Array => Uint8Array.from(bytes);

// vitest runs on node, which has no bun:ffi. `bun run test:windows` covers the
// real DPAPI; this lets the rest of the key file code run on Windows too.
vi.mock<typeof Dpapi>(import("./dpapi.ts"), () => ({
  createDpapiProtector: async () => {
    await Promise.resolve();
    return { protect: copyOf, unprotect: copyOf };
  },
}));
