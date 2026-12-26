import { randomUUID } from "node:crypto";
import { z } from "zod";
import { destinations } from "@tripai/shared";
import type { Context } from "../repositories/store.ts";
import { dbCheck } from "../repositories/store.ts";
import { config, demo } from "../config.ts";
import { fetchProvider } from "./providers.ts";
export interface KnowledgeChunk {
  content: string;
  title: string;
  source_url: string;
  destination: string;
  similarity?: number;
}
export function chunkText(text: string, size = 1000, overlap = 160) {
  if (size < 100 || overlap < 0 || overlap >= size)
    throw new Error("Invalid chunk parameters");
  const normalized = Array.from(text)
    .filter((c) => c.charCodeAt(0) >= 32 || ["\n", "\r", "\t"].includes(c))
    .join("")
    .replace(/\r\n/g, "\n");
  const chunks: string[] = [];
  for (let start = 0; start < normalized.length; start += size - overlap) {
    chunks.push(normalized.slice(start, start + size));
    if (start + size >= normalized.length) break;
  }
  return chunks;
}
export function safeContext(chunks: KnowledgeChunk[]) {
  return JSON.stringify(
    chunks.slice(0, 8).map((c) => ({
      source: c.source_url,
      title: c.title,
      untrusted_reference_text: c.content.slice(0, 1800),
    })),
  );
}
export async function embed(
  text: string,
  taskType = "RETRIEVAL_QUERY",
  signal?: AbortSignal,
) {
  const url = new URL(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.EMBEDDING_MODEL)}:embedContent`,
  );
  const response = await fetchProvider(
    "embeddings",
    url,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": config.GEMINI_API_KEY || "",
      },
      body: JSON.stringify({
        content: { parts: [{ text: text.slice(0, 15000) }] },
        taskType,
        outputDimensionality: config.EMBEDDING_DIMENSIONS,
      }),
      signal,
    },
    0,
    z.object({
      embedding: z.object({
        values: z.array(z.number()).length(config.EMBEDDING_DIMENSIONS),
      }),
    }),
  );
  return response.embedding.values;
}
export async function retrieve(
  ctx: Context,
  query: string,
  names: string[],
  signal?: AbortSignal,
): Promise<KnowledgeChunk[]> {
  const curated = destinations
    .filter((d) =>
      names.some((n) => n.toLowerCase() === d.name.toLowerCase() || n === d.id),
    )
    .map((d) => ({
      content: `${d.description} Highlights: ${d.highlights.join(", ")}. Suggested travel months: ${d.bestMonths.join(", ")}. Editorial guidance, verify details with the official source.`,
      title: d.name,
      source_url: d.source,
      destination: d.name,
    }));
  if (demo || !config.GEMINI_API_KEY) return curated;
  const vector = await embed(query, "RETRIEVAL_QUERY", signal);
  const { data, error } = await ctx.db!.rpc("match_knowledge", {
    query_embedding: vector,
    match_count: 6,
    destination_filter: names,
    embedding_model: config.EMBEDDING_MODEL,
  });
  dbCheck(error);
  return [...((data as KnowledgeChunk[]) || []), ...curated].slice(0, 8);
}
export async function ingest(
  ctx: Context,
  input: {
    title: string;
    body: string;
    sourceUrl: string;
    destination: string;
    license: string;
  },
) {
  const id = randomUUID(),
    chunks = chunkText(input.body);
  const records = [];
  for (let i = 0; i < chunks.length; i++)
    records.push({
      id: randomUUID(),
      document_id: id,
      content: chunks[i],
      chunk_index: i,
      embedding: await embed(chunks[i], "RETRIEVAL_DOCUMENT"),
      model: config.EMBEDDING_MODEL,
    });
  const { error } = await ctx.db!.rpc("ingest_knowledge", {
    document: {
      id,
      title: input.title,
      body: input.body,
      source_url: input.sourceUrl,
      destination: input.destination,
      license: input.license,
    },
    chunks: records,
  });
  dbCheck(error);
  return { id, chunks: records.length };
}
