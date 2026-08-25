# uploader

An authenticated upload endpoint backed by Cloudflare R2. A successful upload
returns its permanent public URL as plain text.

## Set up Cloudflare

Install dependencies and authenticate Wrangler:

```bash
bun install
bunx wrangler login
```

Create the R2 bucket:

```bash
bunx wrangler r2 bucket create uploader
```

In the R2 bucket settings, connect `cdn.files.agents.mnm91.com` as a public
custom domain. Do not enable the development-only `r2.dev` URL.

Create the upload token and deploy the Worker:

```bash
openssl rand -hex 32
bunx wrangler secret put FILE_HOST_TOKEN
bun run deploy
```

Keep the generated token in `FILE_HOST_TOKEN` wherever the upload skill runs.
The value must match the Worker secret.

## Upload

```bash
curl -sS --fail-with-body -X PUT -T ./login-flow.mp4 \
  -H "X-Upload-Token: $FILE_HOST_TOKEN" \
  "https://files.agents.mnm91.com/login-flow.mp4"
```

The response is a URL such as:

```text
https://cdn.files.agents.mnm91.com/login-flow-a84d8b55c4026c1085eb429fd588faa2.mp4
```

Uploads are limited to 100 MB by the Cloudflare Free account plan. Image and
video types supported by the skill render inline. Other file types download as
attachments.

## Develop

Put a local token in an ignored `.dev.vars` file:

```text
FILE_HOST_TOKEN=local-development-token
```

Then run:

```bash
bun run dev
bun test
bun run typecheck
```
