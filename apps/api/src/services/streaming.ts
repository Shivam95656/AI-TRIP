import { z } from "zod";
import { config } from "../config.ts";
import { AppError } from "../lib/errors.ts";
import { providerHealth } from "./providers.ts";
export function partialAnswer(json: string) {
  const match = json.match(/"text"\s*:\s*"((?:[^"\\]|\\.)*)/s);
  if (!match) return "";
  try {
    return JSON.parse(`"${match[1]}"`) as string;
  } catch {
    return "";
  }
}
const chunkSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({ parts: z.array(z.object({ text: z.string().optional() })) })
          .optional(),
      }),
    )
    .optional(),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().optional(),
      candidatesTokenCount: z.number().optional(),
    })
    .optional(),
});
export async function streamGemini(
  body: unknown,
  signal: AbortSignal | undefined,
  onText: (text: string) => void,
) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.GEMINI_MODEL)}:streamGenerateContent?alt=sse`;
  const response = await fetch(url, {
    method: "POST",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": config.GEMINI_API_KEY!,
    },
    body: JSON.stringify(body),
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(120000)])
      : AbortSignal.timeout(120000),
  });
  if (!response.ok || !response.body)
    throw new AppError(
      503,
      "AI_STREAM_UNAVAILABLE",
      "The assistant stream is unavailable. Try again shortly.",
    );
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let buffer = "",
    json = "",
    emitted = "";
  let usageMetadata:
    { promptTokenCount?: number; candidatesTokenCount?: number } | undefined;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer = (buffer + decoder.decode(value, { stream: true })).replaceAll(
        "\r\n",
        "\n",
      );
      let boundary;
      while ((boundary = buffer.indexOf("\n\n")) >= 0) {
        const event = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        for (const line of event.split("\n")) {
          if (!line.startsWith("data:")) continue;
          const raw = line.slice(5).trim();
          if (!raw || raw === "[DONE]") continue;
          const chunk = chunkSchema.parse(JSON.parse(raw));
          json += (chunk.candidates?.[0]?.content?.parts || [])
            .map((p) => p.text || "")
            .join("");
          if (chunk.usageMetadata) usageMetadata = chunk.usageMetadata;
          const answer = partialAnswer(json);
          if (answer.startsWith(emitted) && answer.length > emitted.length) {
            onText(answer.slice(emitted.length));
            emitted = answer;
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
  providerHealth.set("gemini", {
    lastSuccess: new Date().toISOString(),
    failures: 0,
  });
  return {
    candidates: [{ content: { parts: [{ text: json }] } }],
    usageMetadata,
  };
}
