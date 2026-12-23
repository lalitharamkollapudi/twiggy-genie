# Dataset Directory (`data/`)

Drop your unzipped dataset files here (JSON or CSV).

Once added, `scripts/seed.ts` will detect and load them into Neon Postgres via Drizzle ORM.
If no dataset files are present yet, `scripts/seed.ts` falls back to a small clearly-labeled sample Indian restaurant dataset so you can test the full app end-to-end immediately.
