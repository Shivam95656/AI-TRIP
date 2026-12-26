import { expect, it } from "vitest";
import { z } from "zod";
import { geminiSchema } from "../apps/api/src/services/gemini-schema.ts";

it("keeps the output structure while enforcing complex bounds after generation", () => {
  const schema = z.object({
    days: z
      .array(
        z.object({
          id: z.string().uuid(),
          cost: z.number().int().min(0).max(100),
        }),
      )
      .min(1)
      .max(31),
    action: z.enum(["answer", "propose"]),
    maximum: z.string().max(10),
  });
  const output = geminiSchema(schema);
  const text = JSON.stringify(output);
  expect(text).not.toContain('"maxItems"');
  expect(text).not.toContain('"format"');
  expect(text).not.toContain('"minimum"');
  expect(output.required).toEqual(["days", "action", "maximum"]);
  expect(output.properties).toHaveProperty("maximum");
  expect(text).toContain('"enum":["answer","propose"]');
  expect(
    schema.safeParse({
      days: [{ id: "invalid", cost: -1 }],
      action: "answer",
      maximum: "ok",
    }).success,
  ).toBe(false);
});
