// Select only the prefix needed for this page instead of sorting the entire database.
export function sortedPage<T>(rows: readonly T[], compare: (a: T, b: T) => number, page: number, pageSize: number): T[] {
  const safePage = Math.min(Math.max(1, Math.floor(page)), Math.max(1, Math.ceil(rows.length / pageSize)));
  const end = Math.min(rows.length, safePage * pageSize);
  const start = (safePage - 1) * pageSize;
  const ordered = (a: { row: T; index: number }, b: { row: T; index: number }) => compare(a.row, b.row) || a.index - b.index;
  const heap = rows.slice(0, end).map((row, index) => ({ row, index }));
  const sink = (index: number) => {
    while (index * 2 + 1 < heap.length) {
      let child = index * 2 + 1;
      if (child + 1 < heap.length && ordered(heap[child + 1], heap[child]) > 0) child++;
      if (ordered(heap[index], heap[child]) >= 0) break;
      [heap[index], heap[child]] = [heap[child], heap[index]];
      index = child;
    }
  };
  for (let i = Math.floor(heap.length / 2) - 1; i >= 0; i--) sink(i);
  for (let i = end; i < rows.length; i++) {
    const row = rows[i];
    const cmp = compare(row, heap[0].row);
    if (cmp > 0 || (cmp === 0 && i >= heap[0].index)) continue;
    heap[0] = { row, index: i };
    sink(0);
  }
  return heap.sort(ordered).slice(start).map(entry => entry.row);
}
