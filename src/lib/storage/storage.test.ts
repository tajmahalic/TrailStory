import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { clear, createStore, get, set } from "idb-keyval";
import { buildJourney } from "../journey/build";
import { deleteJourney, getLastOpened, listJourneys, loadJourney, saveJourney, setLastOpened } from "./index";

const store = createStore("trailstory", "journeys");
beforeEach(async () => { await clear(store); });
describe("transactional journey storage", () => {
  it("keeps all index entries when saves overlap", async () => {
    const journeys = Array.from({ length: 10 }, (_, i) => buildJourney([], { id: String(i), title: String(i) }));
    await Promise.all(journeys.map(saveJourney));
    expect(await listJourneys()).toHaveLength(10);
    expect(await loadJourney("0")).toEqual(journeys[0]);
  });
  it("deletes the record, index entry, and last-opened pointer together", async () => {
    await saveJourney(buildJourney([], { id: "a", title: "A" }));
    await setLastOpened("a"); await deleteJourney("a");
    expect(await listJourneys()).toEqual([]);
    expect(await loadJourney("a")).toBeUndefined();
    expect(await getLastOpened()).toBeUndefined();
  });
  it("aborts the entire save when the stored index is malformed", async () => {
    await set("index", "corrupt", store);
    await expect(saveJourney(buildJourney([], { id: "a", title: "A" }))).rejects.toBeDefined();
    expect(await get("journey:a", store)).toBeUndefined();
    expect(await get("index", store)).toBe("corrupt");
  });
});
