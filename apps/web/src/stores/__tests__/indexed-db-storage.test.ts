import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { indexedDbStorage } from "../indexed-db-storage";

const NAME = "workspaces";
const VALUE = { state: { count: 1 }, version: 3 };

function localStorageWith(entries: Record<string, string>) {
  const items = new Map(Object.entries(entries));
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => items.get(key) ?? null,
      removeItem: (key: string) => items.delete(key),
    },
  });
  return items;
}

describe("indexedDbStorage", () => {
  beforeEach(() => {
    vi.stubGlobal("indexedDB", new IDBFactory());
    localStorageWith({});
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reads back what it wrote, keeping only the last of a burst", async () => {
    const failed = vi.fn();
    const storage = indexedDbStorage<{ count: number }>(failed);
    expect(await storage.getItem(NAME)).toBeNull();
    storage.setItem(NAME, VALUE);
    storage.setItem(NAME, { ...VALUE, state: { count: 2 } });

    await vi.waitFor(
      async () => {
        const stored = await indexedDbStorage<{ count: number }>(failed).getItem(NAME);
        expect(stored?.state.count).toBe(2);
      },
      { timeout: 2000 },
    );
    expect(failed).not.toHaveBeenCalled();
  });

  it("moves an existing workspace over from local storage", async () => {
    const items = localStorageWith({ [NAME]: JSON.stringify(VALUE) });
    expect(await indexedDbStorage(vi.fn()).getItem(NAME)).toEqual(VALUE);
    expect(items.size).toBe(0);
    expect(await indexedDbStorage(vi.fn()).getItem(NAME)).toEqual(VALUE);
  });

  it("reports a browser without storage and never throws", async () => {
    vi.stubGlobal("indexedDB", undefined);
    const failed = vi.fn();
    expect(await indexedDbStorage(failed).getItem(NAME)).toBeNull();
    expect(failed).toHaveBeenCalledOnce();
  });
});
