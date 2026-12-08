# Deployment

The frontend is a Vite SPA and can be deployed from the repository root to Vercel. The Express service can be deployed from the same root to Render using `render.yaml`. The project also supports running both on a single Node host through `npm run build` and `npm start`.

## 1. Configure MongoDB Atlas and Gemini

Create an Atlas database user and choose an application database in the connection URI. Allow the Render egress addresses configured for your service. The backend connects through `MONGODB_URI`. Make sure the credential used by `npm run index:atlas` can manage search indexes.

Supply your Gemini API key only on the backend and, if needed, in your local ignored `.env` while seeding embeddings. Set `RETRIEVAL_MODE=atlas`, seed with `npm run seed -- --embed`, submit the index with `npm run index:atlas`, and wait for it to be ready.

## 2. Deploy Express on Render

Connect the repository to Render and create a Blueprint from `render.yaml`, or create a Node web service with the equivalent options. Add the Atlas URI, Gemini key, and Vercel production origin (for example `https://your-project.vercel.app`) through the dashboard. The Blueprint generates the signing secret. It uses one free service and disables automatic application deploys. For continuous availability or larger ingestion jobs, select a hosting plan that keeps the service running.

After Render reports the service healthy, request `/api/health` on its HTTPS origin. Expect HTTP 200, connected MongoDB, and your intended retrieval and AI settings. Gemini is configured when the key is present. An actual generated answer verifies provider access.

## 3. Deploy the Vite SPA on Vercel

From the app root, generate the Vercel project configuration with the real Express origin:

```sh
npm run configure:vercel -- https://your-api.onrender.com
```

Import or link this repository to Vercel with its root directory set to the repository root. The generated configuration builds with `npm run build`, serves `client/dist`, proxies `/api/*` to Express, and handles SPA deep links. Use that generated configuration in the deployment. Confirm that `CLIENT_URL` on Render is an exact match for the frontend HTTPS origin. For a dedicated preview, use an intentionally configured `PUBLIC_ORIGIN`.

Anuvada uses secure, same-site, HttpOnly production cookies. The same-origin proxy keeps browser traffic on Vercel and preserves the cookie’s host and path. HTTPS, origin checks, and the application request header are required for authenticated writes.

## 4. Verify the hosted stack

Open the Vercel URL and refresh directly on `/library/bhagavad_gita`. Call `/api/health` through the Vercel URL. With a temporary reader account, verify login, reload, and private conversation history. Ask for `Bhagavad Gita 2:47` to verify source fidelity, then ask an unnumbered conceptual question to verify hybrid retrieval and citation-supported generation. Sign out and verify that protected resources require sign-in. Use `npm run evaluate -- --live --verbose` to measure the configured live pipeline.

## Environment reference

| Variable | Purpose |
| --- | --- |
| `PORT`, `NODE_ENV`, `TRUST_PROXY` | Listener, environment, and trusted reverse-proxy hops |
| `MONGODB_URI` | Local MongoDB or MongoDB Atlas URI including the database name |
| `JWT_SECRET` | Backend signing secret, at least 32 characters in production |
| `CLIENT_URL`, `PUBLIC_ORIGIN` | Allowed browser origins; use HTTPS in production |
| `ALLOW_GUEST` | Whether anonymous users can submit questions |
| `AI_PROVIDER`, `GEMINI_API_KEY` | Gemini integration or explicit `none` |
| `LLM_MODEL`, `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS` | Provider model names and vector dimension |
| `RETRIEVAL_MODE`, `VECTOR_INDEX_NAME` | Keyword or Atlas retrieval and the Atlas index name |
| `RAG_TOP_K`, `RAG_MIN_RELEVANCE` | Context passage count and semantic score threshold |
| `AI_TEMPERATURE`, `AI_TIMEOUT_MS` | Generation temperature and per-provider-request deadline |
| `SEED_ON_START`, `SERVE_CLIENT` | Starter corpus initialization and built-SPA serving |
| `VITE_API_URL` | Public API path or URL; default `/api` |

Official references: [Vercel rewrites](https://vercel.com/docs/routing/rewrites) · [Render Blueprint YAML](https://render.com/docs/blueprint-spec) · [Gemini Interactions API](https://aistudio.google.com/api-reference/interactions-api)
