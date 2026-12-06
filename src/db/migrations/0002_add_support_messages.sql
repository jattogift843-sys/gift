CREATE TABLE "support_messages" (
	"seq" bigserial NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"sender" text NOT NULL,
	"sender_id" text,
	"body" text DEFAULT '',
	"file_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"read_by_user" boolean DEFAULT false NOT NULL,
	"read_by_admin" boolean DEFAULT false NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text
);
--> statement-breakpoint
CREATE INDEX "support_messages_user_idx" ON "support_messages" USING btree ("user_id");