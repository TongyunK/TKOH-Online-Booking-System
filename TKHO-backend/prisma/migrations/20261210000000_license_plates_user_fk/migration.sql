-- Link license_plates.user_id to user.id for Prisma relation / reservedBy orderBy.
UPDATE "license_plates" SET "user_id" = NULL
WHERE "user_id" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "user" u WHERE u.id = "license_plates"."user_id");

ALTER TABLE "license_plates"
  ADD CONSTRAINT "license_plates_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "user"("id")
  ON DELETE SET NULL ON UPDATE NO ACTION;
