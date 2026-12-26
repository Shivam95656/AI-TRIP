import { randomUUID } from "node:crypto";
import { mkdir, writeFile, readFile, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import type { DocumentRecord } from "@tripai/shared";
import { demo } from "../config.ts";
import { AppError } from "../lib/errors.ts";
import {
  dbCheck,
  store,
  TripRepository,
  type Context,
} from "../repositories/store.ts";
export function validateFile(
  file: Pick<Express.Multer.File, "buffer" | "size" | "mimetype">,
) {
  if (file.size > 10 * 1024 * 1024)
    throw new AppError(
      413,
      "FILE_TOO_LARGE",
      "Files must be smaller than 10 MB.",
    );
  const b = file.buffer;
  const valid =
    (file.mimetype === "application/pdf" &&
      b.subarray(0, 5).toString() === "%PDF-") ||
    (file.mimetype === "image/png" &&
      b
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
    (file.mimetype === "image/jpeg" &&
      b[0] === 255 &&
      b[1] === 216 &&
      b[2] === 255);
  if (!valid)
    throw new AppError(
      422,
      "INVALID_FILE",
      "Upload a valid PDF, PNG or JPEG file.",
    );
}
export async function listDocuments(
  ctx: Context,
  tripId: string,
): Promise<DocumentRecord[]> {
  await new TripRepository(ctx).get(tripId);
  if (demo)
    return store.state.documents
      .filter((d) => d.tripId === tripId)
      .map((d) => ({ ...d, path: "" }));
  const { data, error } = await ctx
    .db!.from("travel_documents")
    .select("id,tripId:trip_id,name,mime,size,path,createdAt:created_at")
    .eq("trip_id", tripId);
  dbCheck(error);
  return data as unknown as DocumentRecord[];
}
export async function uploadDocument(
  ctx: Context,
  tripId: string,
  file: Express.Multer.File,
) {
  await new TripRepository(ctx).get(tripId, true);
  validateFile(file);
  const id = randomUUID(),
    extension =
      file.mimetype === "application/pdf"
        ? "pdf"
        : file.mimetype === "image/png"
          ? "png"
          : "jpg";
  const path = `${ctx.user.id}/${tripId}/${id}.${extension}`;
  const record: DocumentRecord = {
    id,
    tripId,
    name:
      Array.from(file.originalname)
        .filter((c) => c.charCodeAt(0) >= 32)
        .join("")
        .replace(/[<>"/\\]/g, "")
        .slice(0, 180) || `document.${extension}`,
    mime: file.mimetype,
    size: file.size,
    path,
    createdAt: new Date().toISOString(),
  };
  if (demo) {
    const directory = resolve(".data/documents", ctx.user.id, tripId);
    await mkdir(directory, { recursive: true });
    await writeFile(resolve(directory, `${id}.${extension}`), file.buffer, {
      mode: 0o600,
    });
    store.state.documents.push(record);
    await store.persist();
  } else {
    const { error } = await ctx
      .db!.storage.from("travel-documents")
      .upload(path, file.buffer, { contentType: file.mimetype, upsert: false });
    dbCheck(error);
    const { error: insertError } = await ctx
      .db!.from("travel_documents")
      .insert({
        id,
        trip_id: tripId,
        owner_id: ctx.user.id,
        name: record.name,
        mime: record.mime,
        size: record.size,
        path,
      });
    if (insertError) {
      await ctx.db!.storage.from("travel-documents").remove([path]);
      dbCheck(insertError);
    }
  }
  return { ...record, path: "" };
}
async function getDocument(ctx: Context, tripId: string, id: string) {
  await new TripRepository(ctx).get(tripId);
  let record: DocumentRecord | undefined;
  if (demo)
    record = store.state.documents.find(
      (d) => d.id === id && d.tripId === tripId,
    );
  else {
    const { data, error } = await ctx
      .db!.from("travel_documents")
      .select("id,tripId:trip_id,name,mime,size,path,createdAt:created_at")
      .eq("id", id)
      .eq("trip_id", tripId)
      .single();
    dbCheck(error);
    record = data as unknown as DocumentRecord;
  }
  if (!record) throw new AppError(404, "NOT_FOUND", "Document not found.");
  return record;
}
export async function downloadDocument(
  ctx: Context,
  tripId: string,
  id: string,
) {
  const record = await getDocument(ctx, tripId, id);
  if (demo)
    return {
      record,
      buffer: await readFile(resolve(".data/documents", record.path)),
    };
  const { data, error } = await ctx
    .db!.storage.from("travel-documents")
    .createSignedUrl(record.path, 60, { download: record.name });
  dbCheck(error);
  return { record, url: data?.signedUrl };
}
export async function deleteDocument(ctx: Context, tripId: string, id: string) {
  await new TripRepository(ctx).get(tripId, true);
  const record = await getDocument(ctx, tripId, id);
  if (demo) {
    await unlink(resolve(".data/documents", record.path));
    store.state.documents = store.state.documents.filter((d) => d.id !== id);
    await store.persist();
  } else {
    const { error } = await ctx
      .db!.storage.from("travel-documents")
      .remove([record.path]);
    dbCheck(error);
    const { error: deleteError } = await ctx
      .db!.from("travel_documents")
      .delete()
      .eq("id", id);
    dbCheck(deleteError);
  }
}
