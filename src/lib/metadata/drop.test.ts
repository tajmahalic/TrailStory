import { describe, expect, it } from "vitest";
import { collectDroppedFiles } from "./drop";

const fileEntry = (name: string): FileSystemEntry => ({
  isFile: true, isDirectory: false, name,
  file: (resolve: (f: File) => void) => resolve(new File(["image"], name)),
}) as unknown as FileSystemEntry;
const directoryEntry = (name: string, chunks: FileSystemEntry[][]): FileSystemEntry => ({
  isFile: false, isDirectory: true, name,
  createReader: () => {
    let next = 0;
    return { readEntries: (resolve: (entries: FileSystemEntry[]) => void) => resolve(chunks[next++] ?? []) };
  },
}) as unknown as FileSystemEntry;

describe("folder drops", () => {
  it("reads all directory chunks and preserves nested paths for matching metadata", async () => {
    const nested = directoryEntry("nested", [[fileEntry("photo.jpg"), fileEntry("photo.jpg.json")]]);
    const files = await collectDroppedFiles([directoryEntry("album", [[fileEntry("first.jpg")], [nested], [fileEntry("last.jpg")]])], []);
    expect(files.map((f) => f.webkitRelativePath)).toEqual(["album/first.jpg", "album/nested/photo.jpg", "album/nested/photo.jpg.json", "album/last.jpg"]);
  });
  it("uses normal file drops when directory APIs are unavailable", async () => {
    const files = [new File(["image"], "a.jpg")];
    expect(await collectDroppedFiles([], files)).toBe(files);
  });
  it("bounds directory recursion", async () => {
    let entry = fileEntry("a.jpg");
    for (let i = 0; i < 22; i++) entry = directoryEntry(String(i), [[entry]]);
    await expect(collectDroppedFiles([entry], [])).rejects.toThrow("smaller folder");
  });
});
