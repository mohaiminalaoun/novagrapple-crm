ALTER TABLE "prospects" ADD CONSTRAINT "prospects_org_id_unique" UNIQUE("organization_id","id");--> statement-breakpoint
CREATE TYPE "public"."outreach_channel" AS ENUM('instagram', 'email', 'phone', 'in_person', 'other');--> statement-breakpoint
CREATE TYPE "public"."outreach_direction" AS ENUM('sent', 'received');--> statement-breakpoint
CREATE TABLE "outreach_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"prospect_id" uuid NOT NULL,
	"channel" "outreach_channel" NOT NULL,
	"direction" "outreach_direction" NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"note" text,
	"logged_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outreach_entries_note_not_blank" CHECK (btrim("outreach_entries"."note") <> '')
);--> statement-breakpoint
ALTER TABLE "outreach_entries" ADD CONSTRAINT "outreach_entries_logged_by_users_id_fk" FOREIGN KEY ("logged_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outreach_entries" ADD CONSTRAINT "outreach_entries_prospect_fk" FOREIGN KEY ("organization_id","prospect_id") REFERENCES "public"."prospects"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "outreach_entries_prospect_index" ON "outreach_entries" USING btree ("organization_id","prospect_id","occurred_at","id");
