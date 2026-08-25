const PUBLIC_BASE_URL = "https://cdn.files.agents.mnm91.com";
const MAX_UPLOAD_BYTES = 100_000_000;

const INLINE_MEDIA_TYPES: Record<string, string> = {
  gif: "image/gif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  mov: "video/quicktime",
  mp4: "video/mp4",
  png: "image/png",
  webm: "video/webm",
  webp: "image/webp",
};

interface Env {
  FILES: R2Bucket;
  FILE_HOST_TOKEN: string;
}

function text(body: string, status = 200, headers?: HeadersInit): Response {
  return new Response(body, {
    status,
    headers: {
      "cache-control": "no-store",
      "content-type": "text/plain; charset=utf-8",
      ...headers,
    },
  });
}

function filenameFrom(pathname: string): string | null {
  try {
    const filename = decodeURIComponent(pathname.slice(1));
    return filename && !/[\\/\0]/.test(filename) && filename !== "." && filename !== ".."
      ? filename
      : null;
  } catch {
    return null;
  }
}

function objectKey(filename: string): string {
  const dot = filename.lastIndexOf(".");
  const candidate = dot > 0 ? filename.slice(dot + 1) : "";
  const extension = /^[a-z0-9]{1,10}$/i.test(candidate) ? candidate.toLowerCase() : "";
  const stem = extension ? filename.slice(0, dot) : filename;
  const slug = stem
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "") || "file";
  const suffix = crypto.randomUUID().replaceAll("-", "");

  return `${slug}-${suffix}${extension ? `.${extension}` : ""}`;
}

export default {
  async fetch(request, env): Promise<Response> {
    if (request.method !== "PUT") {
      return text("Method not allowed", 405, { allow: "PUT" });
    }

    if (!env.FILE_HOST_TOKEN) {
      return text("Upload service is not configured", 503);
    }

    if (request.headers.get("x-upload-token") !== env.FILE_HOST_TOKEN) {
      return text("Unauthorized", 401);
    }

    const filename = filenameFrom(new URL(request.url).pathname);
    if (!filename) {
      return text("Use one filename in the request path", 400);
    }

    const contentLength = request.headers.get("content-length");
    if (contentLength && Number(contentLength) > MAX_UPLOAD_BYTES) {
      return text("File exceeds the 100 MB upload limit", 413);
    }

    const key = objectKey(filename);
    const extension = key.slice(key.lastIndexOf(".") + 1);
    const contentType = INLINE_MEDIA_TYPES[extension] ?? "application/octet-stream";
    const contentDisposition = contentType === "application/octet-stream"
      ? `attachment; filename="${key}"`
      : "inline";

    try {
      await env.FILES.put(key, request.body, {
        httpMetadata: {
          cacheControl: "public, max-age=31536000, immutable",
          contentDisposition,
          contentType,
        },
      });
    } catch (error) {
      console.error("R2 upload failed", error);
      return text("Upload failed", 502);
    }

    return text(`${PUBLIC_BASE_URL}/${key}`);
  },
} satisfies ExportedHandler<Env>;
