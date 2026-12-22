CREATE TYPE "public"."prospect_stage" AS ENUM('new', 'contacted', 'replied', 'interested', 'won', 'lost');--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prospects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"handle" text,
	"phone" text,
	"email" text,
	"handle_key" text GENERATED ALWAYS AS (nullif(regexp_replace(regexp_replace(regexp_replace(
	lower(btrim(handle)),
	'^(https?://)?(www\.)?instagram\.com/', ''),
	'[/?#].*$', ''),
	'^@+', ''), '')) STORED,
	"phone_key" text GENERATED ALWAYS AS (nullif(regexp_replace(
	regexp_replace(phone, '[^0-9]', '', 'g'),
	'^1([0-9]{10})$', '\1'), '')) STORED,
	"email_key" text GENERATED ALWAYS AS (nullif(lower(btrim(email)), '')) STORED,
	"gym" text,
	"city" text,
	"stage" "prospect_stage" DEFAULT 'new' NOT NULL,
	"follow_up_on" date,
	"do_not_contact" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prospects_name_not_blank" CHECK (btrim("prospects"."name") <> ''),
	CONSTRAINT "prospects_has_contact" CHECK (coalesce("prospects"."handle_key", "prospects"."phone_key", "prospects"."email_key") is not null)
);
--> statement-breakpoint
ALTER TABLE "prospects" ADD CONSTRAINT "prospects_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "prospects_org_handle_unique" ON "prospects" USING btree ("organization_id","handle_key");--> statement-breakpoint
CREATE UNIQUE INDEX "prospects_org_phone_unique" ON "prospects" USING btree ("organization_id","phone_key");--> statement-breakpoint
CREATE UNIQUE INDEX "prospects_org_email_unique" ON "prospects" USING btree ("organization_id","email_key");