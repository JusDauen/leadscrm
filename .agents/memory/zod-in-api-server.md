---
name: Zod dependency in api-server
description: api-server did not originally have zod as a direct dependency; it was added when route handlers needed inline z.object() validation
---

**Why:** Route handlers in api-server originally used only @workspace/api-zod for validation (pre-generated schemas). When a new handler needed inline z.object() for request body parsing, zod was not in api-server/package.json.

**How to apply:** If you add a route handler that imports `import { z } from "zod"` in api-server, verify "zod": "catalog:" is in artifacts/api-server/package.json dependencies. It has been added.
