import { randomUUID } from "node:crypto";
import { config } from "../apps/api/src/config.ts";
import { serviceClient, dbCheck } from "../apps/api/src/repositories/store.ts";
import { chunkText, embed } from "../apps/api/src/services/rag.ts";
if (!config.GEMINI_API_KEY)
  throw new Error("GEMINI_API_KEY is required to create real embeddings.");
const db = serviceClient();
const { data: documents, error } = await db
  .from("knowledge_documents")
  .select("*");
dbCheck(error);
for (const document of documents || []) {
  const chunks = [];
  for (const [index, content] of chunkText(document.body).entries())
    chunks.push({
      id: randomUUID(),
      content,
      chunk_index: index,
      embedding: await embed(content, "RETRIEVAL_DOCUMENT"),
      model: config.EMBEDDING_MODEL,
    });
  const { error } = await db.rpc("replace_document_chunks", {
    p_document_id: document.id,
    p_chunks: chunks,
  });
  dbCheck(error);
  console.log(`Indexed document ${document.id}: ${chunks.length} chunks`);
}
const { data: destinations, error: destinationError } = await db
  .from("destinations")
  .select("id,name,description,tags");
dbCheck(destinationError);
for (const destination of destinations || []) {
  const embedding = await embed(
    `${destination.name}: ${destination.description} Interests: ${destination.tags.join(", ")}`,
    "RETRIEVAL_DOCUMENT",
  );
  const { error } = await db.from("destination_embeddings").upsert(
    {
      destination_id: destination.id,
      embedding,
      model: config.EMBEDDING_MODEL,
    },
    { onConflict: "destination_id" },
  );
  dbCheck(error);
  console.log(`Indexed destination ${destination.id}`);
}
