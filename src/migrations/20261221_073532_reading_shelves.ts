import { type MigrateUpArgs, type MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_entitlements_shelf" AS ENUM('want_to_read', 'finished');
  ALTER TABLE "entitlements" ADD COLUMN "shelf" "enum_entitlements_shelf";
  ALTER TABLE "entitlements" ADD COLUMN "downloaded_at" timestamp(3) with time zone;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "entitlements" DROP COLUMN "shelf";
  ALTER TABLE "entitlements" DROP COLUMN "downloaded_at";
  DROP TYPE "public"."enum_entitlements_shelf";`)
}
