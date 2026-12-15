"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { confirmAttachmentAction, createAttachmentUploadAction } from "./actions";

const ACCEPT = "application/pdf,image/png,image/jpeg,image/webp";
const MAX_BYTES = 10 * 1024 * 1024;

export function AttachmentUploader({ workspaceId, invoiceId }: { workspaceId: string; invoiceId: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [status, setStatus] = useState<{ busy: boolean; error?: string }>({ busy: false });

  async function upload(file: File) {
    if (file.size > MAX_BYTES) {
      setStatus({ busy: false, error: "Files must be 10 MB or smaller." });
      return;
    }
    setStatus({ busy: true });

    const ticket = await createAttachmentUploadAction(workspaceId, invoiceId, {
      fileName: file.name,
      contentType: file.type,
      size: file.size,
    });
    if (!ticket.ok) {
      setStatus({ busy: false, error: ticket.message });
      return;
    }

    const supabase = createBrowserSupabase();
    const { error } = await supabase.storage.from("attachments").uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: file.type });
    if (error) {
      setStatus({ busy: false, error: "Upload failed. Check the file type and size." });
      return;
    }

    const result = await confirmAttachmentAction(workspaceId, invoiceId, { path: ticket.path, fileName: file.name });
    setStatus({ busy: false, error: result.ok ? undefined : result.message });
    if (result.ok) router.refresh();
  }

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        aria-label="Upload attachment"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
      <Button variant="secondary" size="sm" disabled={status.busy} onClick={() => inputRef.current?.click()}>
        {status.busy ? "Uploading…" : "Upload file"}
      </Button>
      <p className="mt-1 text-xs text-slate-500">PDF, PNG, JPEG or WebP, up to 10 MB.</p>
      {status.error ? (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {status.error}
        </p>
      ) : null}
    </div>
  );
}
