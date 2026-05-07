# Current Issue Prompt

Implement scan timing instrumentation for RoleSift so we can identify why scans feel slow before optimizing models or prompts.

Goals:

1. Add structured, privacy-safe timing data for each scan across extension and backend.
2. Measure extension-side timing: job detection, scan click to background response, result render, and total perceived scan time.
3. Measure background timing: bootstrap/auth/profile/cache/API request stages where applicable.
4. Measure backend timing in `api/analyze-job.js`: request validation, auth/access/profile/cache lookup, OpenAI request, JSON parse, result normalization, credit recording, cache write, and total backend duration.
5. Return timing data to the extension in existing response metadata where possible, using `response.timing` / `roleSiftMeta.debugTiming` rather than inventing a separate format.
6. Do not log raw job text, raw CV/profile text, prompts, model responses, or personal data. Only log durations, scan type, cache hit/miss, input character counts, request IDs, and coarse status codes.
7. Make timings visible in dev/debug logs only, not normal user-facing UI, unless there is already a debug timing surface.
8. Preserve scan behavior, credit behavior, caching behavior, auth behavior, and result shape compatibility.

Suggested timing shape:

```json
{
  "requestId": "scan_...",
  "scanType": "quick | full | deep",
  "totalMs": 0,
  "extension": {
    "detectJobMs": 0,
    "messageRoundTripMs": 0,
    "renderResultMs": 0,
    "perceivedTotalMs": 0
  },
  "background": {
    "totalMs": 0,
    "authMs": 0,
    "profileMs": 0,
    "cacheLookupMs": 0,
    "apiRequestMs": 0,
    "cacheWriteMs": 0
  },
  "backend": {
    "totalMs": 0,
    "validationMs": 0,
    "authMs": 0,
    "accessCheckMs": 0,
    "profileMs": 0,
    "cacheLookupMs": 0,
    "openaiMs": 0,
    "parseMs": 0,
    "normalizeMs": 0,
    "creditRecordMs": 0,
    "cacheWriteMs": 0
  },
  "input": {
    "jobChars": 0,
    "profilePresent": true,
    "cvChars": 0
  },
  "cache": {
    "hit": false,
    "stored": null
  }
}
```

Implementation notes:

- Prefer small helper functions such as `nowMs()`, `elapsedSince(start)`, and `withTiming(timing, key, fn)` if they fit existing style.
- Keep added code scoped and reviewable.
- Timing failures must never fail a scan.
- Use existing debug overlay/logging conventions if present.
- Verify with `npm run check` and `npm run build:extension:private`.
