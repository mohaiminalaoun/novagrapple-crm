import { sql } from 'drizzle-orm';
import {
	boolean,
	check,
	date,
	pgEnum,
	pgTable,
	primaryKey,
	text,
	timestamp,
	index,
	uniqueIndex,
	uuid,
} from 'drizzle-orm/pg-core';

// These rules must stay in step with web/src/data/duplicates.ts.
const HANDLE_KEY = String.raw`nullif(regexp_replace(regexp_replace(regexp_replace(
	lower(btrim(handle)),
	'^(https?://)?(www\.)?instagram\.com/', ''),
	'[/?#].*$', ''),
	'^@+', ''), '')`;
const EMAIL_KEY = String.raw`nullif(lower(btrim(email)), '')`;
const PHONE_KEY = String.raw`nullif(regexp_replace(
	regexp_replace(phone, '[^0-9]', '', 'g'),
	'^1([0-9]{10})$', '\1'), '')`;

export const prospectStage = pgEnum('prospect_stage', [
	'new',
	'contacted',
	'replied',
	'interested',
	'won',
	'lost',
]);

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const organizations = pgTable('organizations', {
	id: uuid('id').primaryKey().defaultRandom(),
	name: text('name').notNull(),
	createdAt: createdAt(),
});

export const prospects = pgTable(
	'prospects',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		organizationId: uuid('organization_id')
			.notNull()
			.references(() => organizations.id),
		name: text('name').notNull(),
		handle: text('handle'),
		phone: text('phone'),
		email: text('email'),
		handleKey: text('handle_key').generatedAlwaysAs(sql.raw(HANDLE_KEY)),
		phoneKey: text('phone_key').generatedAlwaysAs(sql.raw(PHONE_KEY)),
		emailKey: text('email_key').generatedAlwaysAs(sql.raw(EMAIL_KEY)),
		gym: text('gym'),
		city: text('city'),
		stage: prospectStage('stage').notNull().default('new'),
		followUpOn: date('follow_up_on'),
		doNotContact: boolean('do_not_contact').notNull().default(false),
		createdAt: createdAt(),
		updatedAt: timestamp('updated_at', { withTimezone: true })
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
	},
	(table) => [
		index('prospects_org_created_index').on(table.organizationId, table.createdAt, table.id),
		uniqueIndex('prospects_org_handle_unique').on(table.organizationId, table.handleKey),
		uniqueIndex('prospects_org_phone_unique').on(table.organizationId, table.phoneKey),
		uniqueIndex('prospects_org_email_unique').on(table.organizationId, table.emailKey),
		check('prospects_name_not_blank', sql`btrim(${table.name}) <> ''`),
		check(
			'prospects_has_contact',
			sql`coalesce(${table.handleKey}, ${table.phoneKey}, ${table.emailKey}) is not null`,
		),
	],
);

export const users = pgTable(
	'users',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: text('name').notNull(),
		email: text('email').notNull(),
		passwordHash: text('password_hash').notNull(),
		createdAt: createdAt(),
	},
	(table) => [uniqueIndex('users_email_unique').on(sql`lower(${table.email})`)],
);

export const memberships = pgTable(
	'memberships',
	{
		userId: uuid('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		organizationId: uuid('organization_id')
			.notNull()
			.references(() => organizations.id, { onDelete: 'cascade' }),
		createdAt: createdAt(),
	},
	(table) => [primaryKey({ columns: [table.userId, table.organizationId] })],
);

export const sessions = pgTable('sessions', {
	tokenHash: text('token_hash').primaryKey(),
	userId: uuid('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
	createdAt: createdAt(),
});
