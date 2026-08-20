## A Note on Language Choice

The brief specifies Node.js + TypeScript or Python. I chose **plain JavaScript** because I am
more fluent in it and wanted to focus on the logic and reasoning rather than fighting a
compiler. The trade-off (no static type checking) is documented in the Trade-offs section.

| Parameter  | Values            |
| ---------- | ----------------- |
| `group_by` | `source` or `day` |

Response:

```json
{
  "group_by": "source",
  "data": [
    {"label": "the star", "count": 4},
    {"label": "twitter", "count": 2}
  ]
}
```

---

## Database Schema

```sql
CREATE TABLE mentions (
  id            SERIAL PRIMARY KEY,
  external_id   TEXT NOT NULL UNIQUE,
  source        TEXT NOT NULL,
  title         TEXT,
  content       TEXT,
  url           TEXT,
  author        TEXT,
  published_at  TIMESTAMPTZ,
  engagement    INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### Why this schema?

- **`external_id` as UNIQUE key** — This is the natural identifier from the upstream source. Making it UNIQUE enforces idempotency at the database level, not just application level. Even if the application logic fails, the database will never allow duplicate `external_id` values.
- **`source` normalised to lowercase** — Raw source names in the feed are inconsistent (`"TWITTER"`, `"twitter"`, `"The Star"`, `"thestar"`). We normalise at ingest time so queries like `?source=twitter` work reliably.
- **`title` and `content` nullable** — Social posts (Twitter, Instagram) have no title. Forcing NOT NULL would either lose data or force fake values.
- **`published_at` as TIMESTAMPTZ** — Storing timezone-aware timestamps avoids ambiguity. All incoming formats are normalised to UTC before storage.
- **`engagement` as INTEGER** — The raw feed contains values like `"1,204"` (string with comma). We strip the comma and store as integer so sorting and aggregation work correctly.
- **No ORM** — Schema is defined explicitly in `migration.sql`. Every column and index is intentional and visible.

### Indexes

- `idx_mentions_source` — speeds up `?source=` filter queries
- `idx_mentions_published_at` — speeds up date range queries
- `idx_mentions_fts` — GIN index for full-text search on title + content

---

## Duplicate Detection

### Rule: `external_id` is the deduplication key

If two records share the same `external_id`, they are treated as the same mention. The second ingest will update the existing row rather than insert a new one (`INSERT ... ON CONFLICT (external_id) DO UPDATE`).

### Why `external_id` and not URL or content hash?

Three approaches were considered:

**Option A — `external_id` (chosen)**
The upstream source assigns this ID. It is stable, fast to index, and unambiguous. When the same file is retried after a pipeline failure, the same IDs come in and no duplicates are created.

**Option B — URL**
The seed data shows that the same article URL can appear with different `external_id` values from different scrapers (`str-99120` and `nst-40021` both point to the same Star URL). Deduplicating by URL would silently discard legitimate cross-source coverage of the same story — which is actually useful signal for a PR monitoring platform.

**Option C — Content hash**
Robust against reposts, but expensive to compute at scale, and minor edits (a corrected typo, an updated engagement count) would be treated as new articles.

**Conclusion:** `external_id` is the most reliable single-field key for idempotency. Cross-source duplicates (same story, different scrapers) are kept as separate rows because they represent separate coverage events.

---

## Data Normalisation

The seed data contained several quality issues, handled as follows:

| Issue                      | Example                               | Fix                                                                                 |
| -------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------- |
| Inconsistent source casing | `"TWITTER"`, `"twitter"`              | `trim().toLowerCase()` at ingest                                                    |
| Trailing spaces in source  | `"malaysiakini "`                     | `trim()`                                                                            |
| Multiple date formats      | ISO, Unix timestamp, DD/MM/YYYY, null | `normaliseDate()` handles all cases; null stored as NULL                            |
| Engagement as string       | `"1,204"`                             | Strip commas, parse as integer                                                      |
| HTML in content            | `<p>`, `<script>alert(1)</script>`    | Strip script/style tags and their content first, then strip all remaining HTML tags |
| Empty title                | `""`                                  | Treated as null                                                                     |

---

## Assumptions

- `external_id` is always assigned by the upstream scraper and is stable across retries.
- Source names should be normalised to lowercase for consistent filtering. The original casing is not preserved.
- Articles with `published_at = null` are stored and returned, but sorted last (`NULLS LAST`).
- The `engagement` field represents a raw count (likes, shares, retweets) and is stored as an integer. Decimal values are floored.
- Cross-source coverage of the same story (same URL, different `external_id`) is intentionally kept as separate rows.

---

## Trade-offs

| Decision                               | Trade-off accepted                                                                                                                                                          |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plain JavaScript instead of TypeScript | Faster to write and easier to reason about without a compiler step. TypeScript would add type safety at the cost of setup complexity.                                       |
| `external_id` deduplication only       | Cross-source duplicates (same story, two scrapers) are kept. A URL-based dedup would collapse them, losing coverage signal.                                                 |
| Row-by-row insert loop                 | Simpler error isolation — one bad record does not abort the whole batch. A bulk `COPY` or multi-row insert would be faster at scale but harder to report per-record errors. |
| SQLite not used                        | PostgreSQL was used as specified. SQLite would simplify local setup but lacks full-text search (`tsvector`) and `ON CONFLICT` upsert behaviour used here.                   |
| No rate limiting                       | Not required by the brief. Would add before production.                                                                                                                     |
| No request validation library          | Manual checks are sufficient for this scope. Would use `zod` or `joi` in production.                                                                                        |

---

## Time Spent

| Session   | Activities                                                           |
| --------- | -------------------------------------------------------------------- |
| Session 1 | Read brief, analyse seed data, design schema and normalisation rules |
| Session 2 | Build ingest endpoint, normalise utilities, migration                |
| Session 3 | Build search and stats endpoints                                     |
| Session 4 | Write tests, fix bugs, write README                                  |

**Total: approximately 6–8 hours across 4 sessions.**

---

## With Another Week, I Would…

1. **Add a `/mentions/stats` date range filter** — currently stats always aggregate all data; filtering by `from`/`to` would make the dashboard chart more useful.
2. **Move to batch upsert** — replace the row-by-row loop with a single `INSERT ... ON CONFLICT` using `unnest()` for better performance at scale.
3. **Add request validation** — use `zod` to validate and type-check incoming records before normalisation.
4. **Improve full-text search** — add language-specific dictionaries for Malay/Bahasa content, which the current `english` tsvector config does not handle well.
5. **Add a `/sources` endpoint** — return a list of known normalised source names, useful for building filter dropdowns in a frontend.
6. **Docker Compose** — wrap the app and PostgreSQL in a Compose file so reviewers can run everything with one command.
