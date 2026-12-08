# Anuvada

**Ancient Wisdom. Modern Understanding.**

Anuvada is an intent-aware reading room for philosophical texts. Ask about a personal dilemma, a concept, a chapter, or a comparison. Anuvada retrieves authentic passages from a selected edition, shows the source first, and adds a separate, cited interpretation when Gemini is available.

Broad language models can misquote philosophical texts and blend traditions. Anuvada limits the evidence by book, retrieves exact references where possible, and checks every generated citation against the retrieved passage IDs. Quotations come directly from MongoDB. Citation checks establish traceability. A generated interpretation can still misread a passage.

![Anuvada home](docs/screenshots/home.png)

## Run locally

Use Node.js 22.13+ (Node 24 used here), npm, and a running local MongoDB instance on port 27017.

```sh
npm ci
npm run setup
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Express automatically seeds **153 passages** across three public-domain English editions. With the default configuration, everything through verified passage retrieval works locally, including accounts, private conversation history, saved passages, and administration. The UI labels this **Passages only**.

Run `npm run build` and `npm start` to serve the built site and API together at [http://localhost:5000](http://localhost:5000). Stop the dev server first to free port 5000.

To open administration, create an account using the UI, then grant its role from the server workspace:

```sh
npm run admin:grant -- reader@example.com
```

The role is checked in MongoDB on each authenticated request. Open **Profile & settings → Open administration**.

## Enable local AI and semantic search

On Windows x64, with the app stopped, run:

```sh
npm run setup:ai
npm run dev
```

Setup downloads and verifies the llama.cpp runtime, Qwen2.5 1.5B Instruct, and Nomic Embed Text v1.5. The models are cached in the ignored `.anuvada-local/` directory and run on the CPU. Allow about 1.3 GB of disk space and enough free memory to run the 1.1 GB chat model alongside the app. The first AI-enabled startup creates 768-dimensional embeddings for the active passages in MongoDB. Subsequent startups reuse them.

The local path embeds the question, scans the selected MongoDB passages with cosine similarity, and fuses those results with keyword ranking. Qwen generates a structured interpretation and the app verifies its passage IDs. The models listen on loopback ports `8091` and `8092`. Questions processed by the local models stay on the machine. [llama.cpp server documentation](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md) · [Qwen model](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF) · [Nomic embedding model](https://huggingface.co/nomic-ai/nomic-embed-text-v1.5-GGUF)

On other platforms, run compatible llama.cpp servers with the same models on those ports and set `AI_PROVIDER=local`, `RETRIEVAL_MODE=local`, `LOCAL_AI_MANAGED=false`, and `AI_TIMEOUT_MS=85000`.

## Cloud AI and semantic search

1. Set `AI_PROVIDER=gemini`, `RETRIEVAL_MODE=keyword`, and `GEMINI_API_KEY` in the root `.env` and restart. Anuvada can generate cited interpretations with keyword retrieval and local MongoDB.
2. For semantic search, supply a MongoDB Atlas URI that includes the application database name and set `RETRIEVAL_MODE=atlas`.
3. Use `npm run seed -- --embed` to embed the verified passages and `npm run index:atlas` to submit the Atlas index. Wait for Atlas to report the index as ready before evaluating hybrid retrieval.
4. Keep credentials in the backend environment. The frontend uses a same-origin `/api` path through Vite or Vercel.

The default Gemini models are `gemini-3.1-flash-lite` for structured generation and `gemini-embedding-2` for 768-dimensional embeddings. Changes to model or dimensions require regenerated embeddings. If dimensions change, use a new `VECTOR_INDEX_NAME` or rebuild the existing index. The retrieval pipeline filters by model version as well as by book. [Gemini models](https://aistudio.google.com/docs/models) · [Gemini embeddings](https://aistudio.google.com/docs/embeddings) · [MongoDB Vector Search](https://www.mongodb.com/docs/atlas/atlas-vector-search/)

## Architecture

```text
React, Vite and Tailwind
   │ HTTPS /api via Vite or Vercel
   ▼
Express ── request validation, session cookie, JWT, and role checks
   ├─ Auth / conversation / bookmarks / administration ── MongoDB via Mongoose
   └─ Guidance ── classify → route by source → rank passages → validate citations
                              │                  │
                         Keyword + exact      Local or Atlas vector search
                              │                  │
                      Verified MongoDB text ← Nomic or Gemini embeddings
                              │
                      Qwen or Gemini structured interpretation
```

1. Zod validates the question and input filters. Classification uses deterministic rules for explicit source requests and a validated Gemini classifier where configured, with rules as fallback.
2. The router respects named and selected texts. Explicit choices constrain search. A saved default source influences automatic ranking. Comparisons retrieve independently per book and stop when any requested text lacks adequate evidence.
3. An exact reference uses indexed passage metadata. For other questions, keyword retrieval uses BM25-style scoring with reviewed theme tags. Atlas queries embed the question and apply book and embedding-version filters. Reciprocal rank fusion uses `1 / (20 + rank)` for lexical hits and `1.25 / (20 + rank)` for semantic hits.
4. The service sends a bounded set of retrieved excerpts to Gemini, with no tools and with interaction storage disabled. Citation validation requires each interpretation to cite existing passage IDs from its own book. The response displays stored translations and verified edition details first.
5. Signed-in requests store one atomic user/assistant exchange. A request ID deduplicates retries. Guest requests can read the library and ask questions without server-side conversation records.

### Project layout

| Path | Purpose |
| --- | --- |
| `client/src/pages/` | Landing, reading room, library, account, and administration routes |
| `server/src/app.js` | Express, middleware, REST entry points, and optional SPA serving |
| `server/src/topics.js`, `retrieval.js`, `guidance.js` | Classification/routing, ranking, and the citation-checked guidance pipeline |
| `server/src/provider.js` | Server-side Gemini Interactions API and embedding adapter |
| `server/src/models.js`, `corpus.js` | MongoDB schema, ingestion, embedding versioning, and worker |
| `data/starter.json` | Vendored, attributed translations and reviewed theme tags |
| `data/evaluation.json` | Manually labeled questions and expected references |
| `server/test/` | Unit and integration tests against a disposable local MongoDB database |

## Collection and deployment

- [Corpus, source editions, and ingestion](docs/CORPUS.md)
- [REST API reference](docs/API.md)
- [Deployment and environment setup](docs/DEPLOYMENT.md)

![Source-first reading room](docs/screenshots/reading-room.png)

[Library screenshot](docs/screenshots/library.png) · [Mobile screenshot](docs/screenshots/mobile.png)

## Verification

```sh
npm test
npm run build
npm run evaluate -- --report
npm run check:browser
npm run check:ai
```

The browser check uses locally installed Chrome by default. Set `ANUVADA_BROWSER_CHANNEL=msedge` to use Edge, or another supported Playwright browser channel. The check creates and removes a temporary reader in the target local installation. Use `ANUVADA_BASE_URL` to target the built app or a dedicated test deployment.

The 14-case local evaluation measured **14/14 intent classifications**, **14/14 source routes**, **70.9% mean Precision@up to 5**, **100% stored quotation matches**, and **3/3 unsupported cases handled as expected**. Precision uses at most five returned passages and uses a denominator of one for exact single-verse lookups. These metrics describe this small evaluation set. Individual results and measured p50/p95 latency are in the [evaluation report](docs/evaluation-results.json).

The test suite covers authentication, permissions, exact references, hybrid fusion, source boundaries, citation verification, failover, persistence, bookmarks, and administration. Run `npm run check:ai` with the local models running to verify live grounded answers, semantic retrieval, and saved explanations. Use `npm run evaluate -- --live --verbose` for a larger evaluation against the configured provider. Gemini, Atlas indexing, and hosted deployment require separate cloud configuration and verification.

Local live verification used real model inference and MongoDB across five cases. It passed exact verse lookup, a follow-up grounded in the same verse, hybrid conceptual retrieval, a two-book comparison, and an unsupported question. The run also saved and retrieved a generated explanation and confirmed the two-turn conversation persisted. The four generated answers took about 12–29 seconds on the test machine.

The starter library contains selected passages and chapters. English is the source translation language. Hindi, Spanish, and French are configurable for generated interpretations. Local keyword relevance varies by wording. A larger independently annotated corpus and multilingual retrieval evaluation would improve coverage.
