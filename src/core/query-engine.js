export class QueryEngine {
  filter(items, predicate) {
    return items.filter(predicate);
  }

  sort(items, compareFn) {
    return [...items].sort(compareFn);
  }

  findById(items, id) {
    return items.find((item) => item.id === id) ?? null;
  }
}