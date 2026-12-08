# REST API

Send JSON to `/api` with `Content-Type: application/json` wherever the request has a body. For writes, send `X-Anuvada-Request: 1`. Browser requests use same-origin cookies. Clients on a configured origin must send credentials. Login returns an HttpOnly session cookie and the public user record.

## Authentication

| Method and endpoint | Input and result |
| --- | --- |
| `POST /auth/register` | `{name,email,password}` → 201 and `{user}` |
| `POST /auth/login` | `{email,password}` → `{user}` and cookie |
| `POST /auth/logout` | Revoke the current session and clear its cookie → 204 |
| `GET /auth/me` | `{user}` or `{user:null}` |
| `PATCH /auth/profile` | `{name?,preferences?:{theme?,defaultBook?,language?}}` → `{user}` |
| `DELETE /auth/account` | `{password}` → 204 after account and user data deletion |

## Guidance and library

| Method and endpoint | Input and result |
| --- | --- |
| `POST /chat/query` | `{query,conversationId?,bookIds?,passageId?,requestId?,language?,retryMessageId?}` → structured turn |
| `GET /chat/conversations` | Signed-in conversation history |
| `GET /chat/conversations/:id` | Owned conversation, turns, and role-labelled messages |
| `PATCH /chat/conversations/:id` | `{title}` → updated conversation |
| `DELETE /chat/conversations/:id` | Delete an owned conversation → 204 |
| `DELETE /chat/conversations` | Delete signed-in user’s conversations → 204 |
| `GET /books` | Optional `q` and `theme` → `{books,themes}` |
| `GET /books/:id` | Book slug → indexed chapters, passage count, themes, and edition |
| `GET /books/:id/passages` | Optional `q`, `chapter`, `theme`, `page` → paged `{passages,total,page,pageSize}` |
| `GET /passages/:id` | Stable passage ID → `{passage}` |
| `GET /search` | Optional `q`, `book`, `theme`, `page` → paged passages |

A guest can query when enabled. Guest turns have null IDs. Signed-in clients can use a UUID `requestId` for an idempotent write or send the original query with `retryMessageId` to retry an unsuccessful interpretation within the same turn.

```sh
curl -X POST http://localhost:5000/api/chat/query \
  -H "Content-Type: application/json" \
  -H "X-Anuvada-Request: 1" \
  --data '{"query":"Explain Bhagavad Gita 2:47","bookIds":["bhagavad_gita"]}'
```

Abbreviated example from retrieval-only mode:

```json
{
  "conversationId": null,
  "messageId": null,
  "intent": "source_specific",
  "selectedBooks": ["bhagavad_gita"],
  "sources": [{"passageId": "bhagavad_gita:2:47", "book": "Bhagavad Gita", "chapter": 2, "verse": "47", "translator": "Annie Besant"}],
  "explanation": "",
  "practicalReflection": "",
  "followUpQuestions": [],
  "retrievalStatus": "retrieval_only",
  "retrievalMode": "exact",
  "reason": "generation_disabled"
}
```

Every turn includes the reader's original `query`. With AI enabled, questions about other books or general topics can return `retrievalStatus: "general_answer"`. The answer is in `explanation`, both `sources` and `citedPassageIds` are empty, and `libraryReason` records why the answer used general knowledge.

Other statuses are `grounded`, `retrieval_only`, and `insufficient_context`. Sources include the exact `quote`, license, translator, edition, source URL, and original text where available. For a grounded turn, every `interpretations` entry contains `bookId`, `text`, and `citations`. The optional reflection has its own citations. Modes are `exact`, `keyword`, `hybrid`, `keyword_fallback`, and `none`. A hybrid result reports `vectorEngine` as `local` or `atlas`.

## Saved items, feedback, and administration

| Method and endpoint | Input and result |
| --- | --- |
| `POST /bookmarks` | Either `{passageId}` or `{messageId}` → saved item; authenticated |
| `GET /bookmarks` | Signed-in reader’s enriched bookmarks |
| `DELETE /bookmarks/:id` | Delete an owned bookmark → 204 |
| `POST /feedback` | `{messageId,rating,comment?}`, integer rating 1–5 for an owned turn → 204 |
| `GET /admin/books` | Active and inactive books with passage counts; admin |
| `POST /admin/books` | Metadata including an underscored slug, HTTPS source URL and license → 201; admin |
| `PATCH /admin/books/:id` | Editable book fields or `{isActive}`; admin |
| `GET /admin/books/:id/passages` | Paged passages, including inactive texts; admin |
| `POST /admin/ingest` | `{bookId,kind:"upload",reviewed:true,passages,generateEmbeddings?}` or `{bookId,kind:"embed"}` → 202 job; admin |
| `GET /admin/ingestion-jobs` | Recent jobs; admin |
| `GET /admin/ingestion-jobs/:id` | Job status, counts, and safe error details; admin |
| `GET /health` | Database readiness, configured retrieval mode and AI provider. In local mode, includes both model readiness flags and the indexed/total active passage counts. |

Validation failures return 400, missing sessions 401, unauthorized roles/origins 403, unavailable or foreign resources 404, conflicting data 409, oversized requests 413, throttling 429, and temporary service errors 503. Error bodies use `{"error":{"code":"not_found","message":"Conversation was not found."}}`.
