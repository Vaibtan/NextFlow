-- §1 / §7b run lock: at most one running Run per workflow, enforced at the DB.
-- Prisma's @@unique cannot express a WHERE clause, so this is hand-written.
-- POST /api/runs catches the resulting unique-constraint violation (Postgres
-- SQLSTATE 23505 / Prisma P2002) and returns 409 RUN_ALREADY_IN_FLIGHT.
CREATE UNIQUE INDEX "run_one_running_per_workflow"
  ON "Run" ("workflowId")
  WHERE status = 'running';
