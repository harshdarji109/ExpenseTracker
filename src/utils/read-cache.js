const entries = new Map();
const lifetime = 30000;
const capacity = 32;

export function clearReads() {
  for (const remove of entries.values()) remove();
}

// Only cache explicit read operations. The first argument is always the user ID.
export function cachedRead(read) {
  const cache = new Map();
  // Use a per-function identity even when the production build minifies names.

  return (...args) => {
    if (!args[0] || args[1]?.cursor) return read(...args);
    const key = JSON.stringify(args);
    const previous = cache.get(key);
    if (previous && entries.has(previous) && previous.until > Date.now()) return previous.promise;
    if (previous) entries.delete(previous);
    const entry = { until: Date.now() + lifetime };
    const remove = () => {
      if (cache.get(key) === entry) cache.delete(key);
      entries.delete(entry);
    };
    entry.promise = Promise.resolve(read(...args)).catch(error => {
      remove();
      throw error;
    });
    cache.set(key, entry);
    entries.set(entry, remove);
    if (entries.size > capacity) entries.values().next().value();
    return entry.promise;
  };
}

export function mutation(write) {
  return async (...args) => {
    clearReads();
    try {
      return await write(...args);
    } finally {
      clearReads();
    }
  };
}
