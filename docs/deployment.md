# AtlasOps Deployment

AtlasOps deploys as two independent services backed by the existing Supabase PostgreSQL database:

- FastAPI backend on Render, configured by the root `render.yaml`.
- Next.js frontend on Vercel with project root `apps/web`.
- Portfolio routing proxies `/atlasops` and `/atlasops/:path*` to the independent frontend deployment after both direct deployments are healthy.

## Backend

Create a Render Blueprint from this repository. Configure the secrets `DATABASE_URL` and `OPENAI_API_KEY`, plus a comma-separated `CORS_ALLOWED_ORIGINS` containing the direct Vercel origin and `https://snapbiz.ai`. The manifest supplies the model names and caps each client to three AI investigations per hour. Do not expose the MCP process publicly.

Validate both endpoints before configuring the frontend:

```text
GET https://<render-service>/health
GET https://<render-service>/ready
```

## Frontend

Import the repository into Vercel with `apps/web` as the project root. Set `NEXT_PUBLIC_API_BASE_URL` to the Render service origin. The checked-in Vercel configuration builds the app with `/atlasops` as its base path so pages and `_next` assets remain valid behind the portfolio rewrite.

Validate the direct deployment at `https://<vercel-project>/atlasops` before changing portfolio routing.

## Portfolio rewrite

In the separate snapbiz.ai project, add exact external rewrites that preserve the base path:

```json
{
  "rewrites": [
    {
      "source": "/atlasops",
      "destination": "https://<vercel-project>/atlasops"
    },
    {
      "source": "/atlasops/:path*",
      "destination": "https://<vercel-project>/atlasops/:path*"
    }
  ]
}
```

Keep the portfolio and AtlasOps deployments independent. Never place database or OpenAI credentials in frontend or portfolio environment variables.
