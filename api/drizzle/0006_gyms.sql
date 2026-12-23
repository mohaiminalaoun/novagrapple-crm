CREATE TABLE "gyms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"city" text,
	"handle" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gyms_org_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "gyms_name_not_blank" CHECK (btrim("gyms"."name") <> ''),
	CONSTRAINT "gyms_city_not_blank" CHECK (btrim("gyms"."city") <> ''),
	CONSTRAINT "gyms_handle_not_blank" CHECK (btrim("gyms"."handle") <> '')
);
--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "gym_id" uuid;--> statement-breakpoint
ALTER TABLE "gyms" ADD CONSTRAINT "gyms_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gyms_org_created_index" ON "gyms" USING btree ("organization_id","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "gyms_org_name_city_unique" ON "gyms" USING btree ("organization_id",lower(btrim("name")),lower(btrim(coalesce("city", ''))));--> statement-breakpoint
ALTER TABLE "prospects" ADD CONSTRAINT "prospects_gym_fk" FOREIGN KEY ("organization_id","gym_id") REFERENCES "public"."gyms"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "prospects_org_gym_index" ON "prospects" USING btree ("organization_id","gym_id","created_at","id");--> statement-breakpoint
-- One gym per name and city, spelled as on the oldest prospect.
INSERT INTO "gyms" ("organization_id", "name", "city")
SELECT DISTINCT ON ("organization_id", lower(btrim("gym")), lower(btrim(coalesce("city", ''))))
	"organization_id", btrim("gym"), nullif(btrim("city"), '')
FROM "prospects"
WHERE btrim("gym") <> ''
ORDER BY "organization_id", lower(btrim("gym")), lower(btrim(coalesce("city", ''))), "created_at", "id";--> statement-breakpoint
UPDATE "prospects"
SET "gym_id" = "gyms"."id"
FROM "gyms"
WHERE "gyms"."organization_id" = "prospects"."organization_id"
	AND lower(btrim("gyms"."name")) = lower(btrim("prospects"."gym"))
	AND lower(btrim(coalesce("gyms"."city", ''))) = lower(btrim(coalesce("prospects"."city", '')));
