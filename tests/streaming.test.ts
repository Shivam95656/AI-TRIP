import { afterEach, describe, expect, it, vi } from "vitest";
import {
  partialAnswer,
  streamGemini,
} from "../apps/api/src/services/streaming.ts";
import { activityReminderWindow } from "../apps/api/src/domain/reminders.ts";
afterEach(() => vi.unstubAllGlobals());
describe("provider streaming boundary", () => {
  it("streams escaped Unicode text through fragmented CRLF events", async () => {
    const chunks = [
      '{"text":"Plan a ',
      "café visit\\n",
      'tomorrow","proposal":null}',
    ];
    const wire = chunks
      .map(
        (text) =>
          "data: " +
          JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) +
          "\r\n\r\n",
      )
      .join("");
    const bytes = new TextEncoder().encode(wire);
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            new ReadableStream({
              start(c) {
                for (let i = 0; i < bytes.length; i += 7)
                  c.enqueue(bytes.slice(i, i + 7));
                c.close();
              },
            }),
          ),
      ),
    );
    let output = "";
    const result = await streamGemini({}, undefined, (t) => (output += t));
    expect(output).toBe("Plan a café visit\ntomorrow");
    expect(
      JSON.parse(result.candidates[0].content.parts[0].text).proposal,
    ).toBeNull();
  });
  it("rejects an unavailable provider without inventing output", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 503 })),
    );
    await expect(streamGemini({}, undefined, () => {})).rejects.toMatchObject({
      status: 503,
    });
  });
  it("does not emit an unfinished escape sequence", () => {
    expect(partialAnswer('{"text":"hello\\u0')).toBe("");
  });
});
describe("timezone-aware reminders", () => {
  it("uses destination local time", () => {
    expect(
      activityReminderWindow(
        "2027-01-02",
        "10:00:00",
        "Asia/Kolkata",
        Date.parse("2027-01-02T04:10:00Z"),
      ),
    ).toBe(true);
  });
  it("does not notify after the activity", () => {
    expect(
      activityReminderWindow(
        "2027-01-02",
        "10:00",
        "Asia/Kolkata",
        Date.parse("2027-01-02T05:00:00Z"),
      ),
    ).toBe(false);
  });
  it("ignores unknown timezones", () => {
    expect(activityReminderWindow("2027-01-02", "10:00", "Unknown/Place")).toBe(
      false,
    );
  });
});
