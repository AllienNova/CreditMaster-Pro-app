/** Shared, fail-closed contracts for web and native route verification. */
export function validateSeedDocument(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Seed document must be an object");
  }
  return value;
}

function validSegment(value) {
  return (
    (typeof value === "string" &&
      value.trim().length > 0 &&
      ![".", ".."].includes(value)) ||
    (typeof value === "number" && Number.isSafeInteger(value))
  );
}

export function expandDynamic(all, seeds) {
  validateSeedDocument(seeds);
  const expanded = [];
  const unseeded = [];
  for (const pattern of all) {
    const segments = pattern.split("/");
    const tokens = segments.map((segment) => {
      const optional = segment.match(/^\[\[\.\.\.([^\]]+)\]\]$/);
      if (optional)
        return { name: optional[1], multiple: true, optional: true };
      const catchAll = segment.match(/^\[\.\.\.([^\]]+)\]$/);
      if (catchAll)
        return { name: catchAll[1], multiple: true, optional: false };
      const single = segment.match(/^\[([^\]]+)\]$/);
      return single ? { name: single[1], multiple: false } : null;
    });
    const parameters = tokens.filter(Boolean);
    if (parameters.length === 0) {
      expanded.push({ route: pattern, pattern });
      continue;
    }
    const seed = seeds[pattern];
    const values =
      parameters.length === 1 && !parameters[0].multiple && validSegment(seed)
        ? { [parameters[0].name]: seed }
        : seed;
    const valid =
      values !== null &&
      typeof values === "object" &&
      !Array.isArray(values) &&
      parameters.every((parameter) => {
        const value = values[parameter.name];
        return parameter.multiple
          ? Array.isArray(value) &&
              (parameter.optional || value.length > 0) &&
              value.every(validSegment)
          : validSegment(value);
      });
    if (!valid) {
      unseeded.push(pattern);
      continue;
    }
    const route =
      segments
        .flatMap((segment, index) => {
          const parameter = tokens[index];
          if (!parameter) return [segment];
          const value = values[parameter.name];
          return (parameter.multiple ? value : [value]).map((part) =>
            encodeURIComponent(String(part)),
          );
        })
        .join("/") || "/";
    expanded.push({ route, pattern });
  }
  return { expanded, unseeded };
}

export function selectRoutes(all, selected = all) {
  const inventory = new Set(all);
  const unknown = selected.filter((route) => !inventory.has(route));
  if (unknown.length > 0)
    throw new Error(`Unknown route patterns: ${unknown.join(", ")}`);
  return [...new Set(selected)];
}

export function parseAccessibilityScreen(raw) {
  const empty = { elements: 0, texts: [], chars: 0, tree: [] };
  let tree;
  try {
    tree = JSON.parse(raw);
  } catch {
    return empty;
  }
  if (
    !Array.isArray(tree) ||
    tree.some(
      (element) =>
        element === null ||
        typeof element !== "object" ||
        Array.isArray(element) ||
        ["AXLabel", "AXValue"].some(
          (key) => key in element && typeof element[key] !== "string",
        ),
    )
  )
    return empty;
  const texts = tree
    .map((element) => element.AXLabel || element.AXValue || "")
    .filter((value) => value.trim().length > 0);
  return {
    elements: tree.length,
    texts,
    chars: texts.join(" ").trim().length,
    tree,
  };
}

export function summarizeSweep(all, results) {
  const inventory = new Set(all);
  const measured = new Set(results.map((result) => result.pattern));
  const unmeasured = all.filter((route) => !measured.has(route));
  const failing = results.filter(
    (result) =>
      !inventory.has(result.pattern) ||
      result.arrived !== true ||
      result.ok !== true,
  );
  return {
    passed:
      all.length > 0 &&
      results.length > 0 &&
      unmeasured.length === 0 &&
      failing.length === 0,
    unmeasured,
    failing,
  };
}
