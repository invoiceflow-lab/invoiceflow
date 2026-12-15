import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export const ATTACHMENTS_BUCKET = "attachments";
export const LOGOS_BUCKET = "logos";

// Short-lived signed URL for a private object. Only call after the caller's
// access to the object has been verified.
export async function signedUrl(bucket: string, path: string, options: { download?: string; expiresIn?: number } = {}) {
  const { data, error } = await createAdminClient()
    .storage.from(bucket)
    .createSignedUrl(path, options.expiresIn ?? 60, options.download ? { download: options.download } : undefined);
  if (error || !data) return null;
  return data.signedUrl;
}

export async function downloadObject(bucket: string, path: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  const { data, error } = await createAdminClient().storage.from(bucket).download(path);
  if (error || !data) return null;
  return { bytes: new Uint8Array(await data.arrayBuffer()), type: data.type };
}

export async function logoForWorkspace(logoPath: string | null) {
  if (!logoPath) return null;
  const object = await downloadObject(LOGOS_BUCKET, logoPath);
  if (!object) return null;
  const type = logoPath.endsWith(".png") ? "image/png" : "image/jpeg";
  return { bytes: object.bytes, type };
}
