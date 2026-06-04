---
name: Orval params-type collision
description: When an endpoint has both path AND query params, Orval v8.5 exports FooParams from both api.ts (Zod const) and types/ (TS type), causing a re-export clash in api-zod/src/index.ts.
---

## The rule
If a `/reports/{type}/export`-style endpoint has **both** a path param AND query params, Orval generates:
- `api.ts`: `export const FooParams = zod.object({...})`  ← Zod schema, named without "Query"
- `types/fooParams.ts`: `export type FooParams = {...}`  ← TypeScript type, same name

`lib/api-zod/src/index.ts` does `export * from "./generated/api"` + `export * from "./generated/types"`, causing TS2308 ambiguity.

**Why:** Orval names the combined path+query params object the same in both outputs when there's a path parameter. For query-only operations it adds a "Query" suffix to the Zod schema (`FooQueryParams`), which avoids the clash.

**How to apply:** Whenever adding a new endpoint with path params AND query params:
- Consider moving the path param to a query param instead (e.g. `/reports/export?type=...` not `/reports/{type}/export`)
- OR verify the Zod schema in api.ts uses a different name (e.g. ends in QueryParams) from what the types/ directory generates
