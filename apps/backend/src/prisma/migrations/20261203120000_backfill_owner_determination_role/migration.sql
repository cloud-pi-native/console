-- Backfill the determination role onto existing owner member rows
-- (completes 20261123120000_remove_owner_role, which created those rows
-- with an empty roleIds array).
--
-- The owner's determination role is the project's 'Administrateur' system
-- role: it carries PROJECT_PERMS.MANAGE, which confers MANAGE_ROLES — the
-- pinned rule is "owner = member whose carried roles confer MANAGE_ROLES".
-- System roles are identified by type and name, never by oidcGroup: that
-- path is derived from the project slug, which archive() rewrites without
-- touching the roles (precedent: 20261123120000).
--
-- Both statements are idempotent on replay.
--
-- Transfer gap (closed by #3154, accepted on the issue ledger): between this
-- migration and #3154, a transfer upserts the new owner with an empty
-- roleIds array; resolveProjectPermissions still short-circuits the owner to
-- MANAGE, so no user-visible regression.

-- Append the Administrateur role id to every owner member row missing it.
UPDATE "ProjectMembers" pm
SET "roleIds" = pm."roleIds" || pa."id"::text
FROM "Project" p
JOIN "ProjectRole" pa
  ON pa."projectId" = p."id"
 AND pa."type" = 'system:managed'
 AND pa."name" = 'Administrateur'
WHERE pm."projectId" = p."id"
  AND pm."userId" = p."ownerId"
  AND NOT (pa."id"::text = ANY(pm."roleIds"));

-- Safety net (covered by 20261123120000 on real data, re-asserted so the
-- completeness check holds even on a project whose owner row predates it):
-- create the owner member row when missing, carrying the determination role.
INSERT INTO "ProjectMembers" ("projectId", "userId", "roleIds")
SELECT p."id", p."ownerId", ARRAY[pa."id"::text]
FROM "Project" p
JOIN "ProjectRole" pa
  ON pa."projectId" = p."id"
 AND pa."type" = 'system:managed'
 AND pa."name" = 'Administrateur'
WHERE NOT EXISTS (
  SELECT 1 FROM "ProjectMembers" pm
  WHERE pm."projectId" = p."id" AND pm."userId" = p."ownerId"
)
ON CONFLICT ("projectId", "userId") DO NOTHING;
