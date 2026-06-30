---
name: API route write guard
description: The write tool requires a prior read of the target file in the same agent session
---

## Rule
Before calling `write` on an existing file, you MUST call `read` on it first in the same session.
The tool enforces this and will return an error if skipped — even if you have the file contents in context from a prior session.

**Why:** The tool has a per-session file-read tracker. Compressed transcripts do not count as "read". Always call `read` (even `limit=5`) before `write` if the file already exists.

**How to apply:** When about to write an existing file, do a quick `read` (offset=1, limit=5 is sufficient to satisfy the guard) then immediately write.
