import { describe, expect, test } from "bun:test";
import worker from "./index";

type WorkerEnv = Parameters<typeof worker.fetch>[1];

function setup() {
  const uploads: Array<{
    body: string;
    key: string;
    options: R2PutOptions;
  }> = [];

  const env = {
    FILE_HOST_TOKEN: "test-token",
    FILES: {
      async put(key: string, body: ReadableStream | null, options: R2PutOptions) {
        uploads.push({
          body: body ? await new Response(body).text() : "",
          key,
          options,
        });
      },
    },
  } as unknown as WorkerEnv;

  return { env, uploads };
}

describe("file upload worker", () => {
  test("authenticates, stores, and returns the public URL", async () => {
    const { env, uploads } = setup();
    const response = await worker.fetch(new Request("https://files.agents.mnm91.com/Login Flow.mp4", {
      method: "PUT",
      headers: { "x-upload-token": "test-token" },
      body: "video data",
    }), env);

    expect(response.status).toBe(200);
    expect(await response.text()).toMatch(
      /^https:\/\/cdn\.files\.agents\.mnm91\.com\/login-flow-[a-f0-9]{32}\.mp4$/,
    );
    expect(uploads).toHaveLength(1);
    expect(uploads[0]?.key).toMatch(/^login-flow-[a-f0-9]{32}\.mp4$/);
    expect(uploads[0]?.body).toBe("video data");
    expect(uploads[0]?.options.httpMetadata).toEqual({
      cacheControl: "public, max-age=31536000, immutable",
      contentDisposition: "inline",
      contentType: "video/mp4",
    });
  });

  test("rejects a wrong token without touching storage", async () => {
    const { env, uploads } = setup();
    const response = await worker.fetch(new Request("https://files.agents.mnm91.com/file.png", {
      method: "PUT",
      headers: { "x-upload-token": "wrong" },
      body: "data",
    }), env);

    expect(response.status).toBe(401);
    expect(uploads).toHaveLength(0);
  });

  test("rejects nested paths and oversized files", async () => {
    const { env } = setup();
    const nested = await worker.fetch(new Request("https://files.agents.mnm91.com/a/file.png", {
      method: "PUT",
      headers: { "x-upload-token": "test-token" },
    }), env);
    const oversized = await worker.fetch(new Request("https://files.agents.mnm91.com/file.png", {
      method: "PUT",
      headers: {
        "content-length": "100000001",
        "x-upload-token": "test-token",
      },
    }), env);

    expect(nested.status).toBe(400);
    expect(oversized.status).toBe(413);
  });

  test("downloads unknown file types instead of rendering them", async () => {
    const { env, uploads } = setup();
    await worker.fetch(new Request("https://files.agents.mnm91.com/page.html", {
      method: "PUT",
      headers: { "x-upload-token": "test-token" },
      body: "<script>alert(1)</script>",
    }), env);

    expect(uploads[0]?.options.httpMetadata).toMatchObject({
      contentDisposition: expect.stringMatching(/^attachment;/),
      contentType: "application/octet-stream",
    });
  });
});
