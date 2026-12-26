import { z } from "zod";

// Gemini's constrained decoder cannot compile the full nested validation schema.
// Keep its structural contract; enforce all bounds with the original Zod schema.
const applicationOnly = new Set([
  "$schema",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minItems",
  "maxItems",
  "minLength",
  "maxLength",
  "pattern",
  "format",
]);
export function geminiSchema(schema: z.ZodType): Record<string, unknown> {
  function simplify(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(simplify);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !applicationOnly.has(key))
        .map(([key, child]) => [
          key,
          key === "properties" && child && typeof child === "object"
            ? Object.fromEntries(
                Object.entries(child).map(([name, property]) => [
                  name,
                  simplify(property),
                ]),
              )
            : simplify(child),
        ]),
    );
  }
  return simplify(z.toJSONSchema(schema, { target: "draft-7" })) as Record<
    string,
    unknown
  >;
}
