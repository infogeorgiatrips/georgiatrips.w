// Dictionary-free translation helpers. Safe to import from client components:
// they never pull the locale files into the bundle.

export function getNestedValue(obj, path) {
  if (!obj || !path) return undefined;
  return path.split(".").reduce((acc, key) => {
    if (acc && typeof acc === "object" && key in acc) return acc[key];
    return undefined;
  }, obj);
}

/** Resolves `key` in one language's messages. */
export function lookup(messages, key, fallback) {
  if (!key) return "";
  const value = getNestedValue(messages, key);
  if (value !== undefined && value !== null) return value;
  if (fallback !== undefined && fallback !== null) return fallback;
  return key;
}

/** Replaces {name} placeholders; unknown placeholders are left untouched. */
export function interpolate(template, values = {}) {
  return String(template ?? "").replace(/\{(\w+)\}/g, (match, name) =>
    values[name] === undefined || values[name] === null ? match : String(values[name])
  );
}
