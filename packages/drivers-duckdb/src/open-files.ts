import path from "node:path";

export interface OpenFiles<T extends WeakKey> {
  open(filePath: string, create: () => Promise<T>): Promise<T>;
}

const fileKey = (filePath: string): string =>
  path.win32.resolve(filePath).toLowerCase();

// Windows lets one instance at a time open a database file, and this binding
// closes an instance only when it is collected. Opening the file again must
// share the instance that still holds it.
export const createOpenFiles = <T extends WeakKey>(
  platform: NodeJS.Platform = process.platform
): OpenFiles<T> => {
  const instances = new Map<string, WeakRef<T>>();
  return {
    open: async (filePath, create) => {
      if (platform !== "win32") {
        return create();
      }
      const key = fileKey(filePath);
      const held = instances.get(key)?.deref();
      if (held) {
        return held;
      }
      const instance = await create();
      instances.set(key, new WeakRef(instance));
      return instance;
    },
  };
};
