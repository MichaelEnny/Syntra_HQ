import type {
  AddKnowledgeTextResponse,
  CreateUploadUrlResponse,
  FinalizeUploadResponse,
  KnowledgeSource,
} from "@repo/shared";
import { call } from "../projects/api";

const base = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}/knowledge`;

export const addText = (projectId: string, title: string, text: string) =>
  call<KnowledgeSource>(base(projectId), { method: "POST", body: JSON.stringify({ title, text }) }, async (res) =>
    ((await res.json()) as AddKnowledgeTextResponse).source,
  );

export const createUploadUrl = (projectId: string, fileName: string, sizeBytes: number) =>
  call<CreateUploadUrlResponse>(
    `${base(projectId)}/upload-url`,
    { method: "POST", body: JSON.stringify({ fileName, sizeBytes }) },
    async (res) => (await res.json()) as CreateUploadUrlResponse,
  );

export const finalizeUpload = (projectId: string, sourceId: string) =>
  call<KnowledgeSource>(
    `${base(projectId)}/finalize`,
    { method: "POST", body: JSON.stringify({ sourceId }) },
    async (res) => ((await res.json()) as FinalizeUploadResponse).source,
  );

export const deleteSource = (sourceId: string) =>
  call<null>(`/api/knowledge/${encodeURIComponent(sourceId)}`, { method: "DELETE" }, async () => null);

/**
 * PUTs the file to the one-time signed URL, straight to Storage. XHR, not fetch,
 * because only XHR reports upload progress. Resolves true on a 2xx.
 */
export function putFile(
  url: string,
  file: Blob,
  contentType: string,
  onProgress: (fraction: number) => void,
): Promise<boolean> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.onabort = () => resolve(false);
    xhr.send(file);
  });
}
