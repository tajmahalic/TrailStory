/** Read dropped directories completely before presenting one import batch. */
export async function collectDroppedFiles(entries: (FileSystemEntry | null)[], fallback: File[]): Promise<File[]> {
  if (!entries.some(Boolean)) return fallback;
  const files: File[] = [];
  const walk = async (entry: FileSystemEntry, path: string, depth: number): Promise<void> => {
    if (depth > 20 || files.length >= 10_000) throw new Error("Choose a smaller folder (up to 10,000 files and 20 folder levels).");
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
      Object.defineProperty(file, "webkitRelativePath", { value: path + file.name, configurable: true });
      files.push(file);
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      // Chromium returns directory entries in chunks, so drain every chunk.
      for (;;) {
        const chunk = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
        if (!chunk.length) break;
        for (const child of chunk) await walk(child, path + entry.name + "/", depth + 1);
      }
    }
  };
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry) await walk(entry, "", 0);
    else if (fallback[i]) files.push(fallback[i]);
  }
  return files;
}
