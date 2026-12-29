import { sql } from 'drizzle-orm';
import {
	boolean,
	check,
	date,
	foreignKey,
	integer,
	pgEnum,
	pgTable,
	primaryKey,
	text,
	timestamp,
	index,
	unique,
	uniqueIndex,
	uuid,
} from 'drizzle-orm/pg-core';

const HANDLE = 'lower(btrim(handle))';
const LINK_START = String.raw`^(https?://)?((www|m)\.)?`;
// A bare "name.surname" or "name.surname/" is a username, not a link.
const IS_OTHER_LINK = String.raw`${HANDLE} ~ '^(https?://|[^/?#@]+\.[^/?#]+/[^/?#])'
	and ${HANDLE} !~ '${LINK_START}instagram\.com/'`;
// Numbered Facebook profiles all share one path, so only the id tells them apart.
const FACEBOOK_ID_LINK = String.raw`${LINK_START}facebook\.com/profile\.php\?([^#]*&)?id=([0-9]+).*$`;
// Links to other sites keep the site, so the same username on two sites stays distinct.
const HANDLE_KEY = String.raw`nullif(case
	when ${HANDLE} ~ '${FACEBOOK_ID_LINK}'
		then regexp_replace(${HANDLE}, '${FACEBOOK_ID_LINK}', 'facebook.com/profile.php?id=\5')
	when ${IS_OTHER_LINK}
		then regexp_replace(regexp_replace(${HANDLE}, '${LINK_START}', ''), '/*([?#].*)?$', '')
	else regexp_replace(regexp_replace(regexp_replace(
		${HANDLE},
		'${LINK_START}instagram\.com/', ''),
		'[/?#].*$', ''),
		'^@+', '')
end, '')`;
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

const updatedAt = () =>
	timestamp('updated_at', { withTimezone: true })
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date());

export const organizations = pgTable('organizations', {
	id: uuid('id').primaryKey().defaultRandom(),
	name: text('name').notNull(),
	createdAt: createdAt(),
});

export const gyms = pgTable(
	'gyms',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		organizationId: uuid('organization_id')
			.notNull()
			.references(() => organizations.id),
		name: text('name').notNull(),
		// Null when a gym was typed on a prospect whose city was left empty.
		city: text('city'),
		handle: text('handle'),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		index('gyms_org_created_index').on(table.organizationId, table.createdAt, table.id),
		uniqueIndex('gyms_org_name_city_unique').on(
			table.organizationId,
			sql`lower(btrim(${table.name}))`,
			sql`lower(btrim(coalesce(${table.city}, '')))`,
		),
		// Lets prospects reference a gym together with its organization.
		unique('gyms_org_id_unique').on(table.organizationId, table.id),
		check('gyms_name_not_blank', sql`btrim(${table.name}) <> ''`),
		check('gyms_city_not_blank', sql`btrim(${table.city}) <> ''`),
		check('gyms_handle_not_blank', sql`btrim(${table.handle}) <> ''`),
	],
);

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
		gymId: uuid('gym_id'),
		city: text('city'),
		stage: prospectStage('stage').notNull().default('new'),
		followUpOn: date('follow_up_on'),
		doNotContact: boolean('do_not_contact').notNull().default(false),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		// Covering both columns stops a prospect pointing at another organization's gym.
		foreignKey({
			name: 'prospects_gym_fk',
			columns: [table.organizationId, table.gymId],
			foreignColumns: [gyms.organizationId, gyms.id],
		}),
		index('prospects_org_gym_index').on(
			table.organizationId,
			table.gymId,
			table.createdAt,
			table.id,
		),
		index('prospects_org_created_index').on(table.organizationId, table.createdAt, table.id),
		uniqueIndex('prospects_org_handle_unique').on(table.organizationId, table.handleKey),
		uniqueIndex('prospects_org_phone_unique').on(table.organizationId, table.phoneKey),
		uniqueIndex('prospects_org_email_unique').on(table.organizationId, table.emailKey),
		// Lets other tables reference a prospect together with its organization.
		unique('prospects_org_id_unique').on(table.organizationId, table.id),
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

export const apiKeys = pgTable(
	'api_keys',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		userId: uuid('user_id').notNull(),
		organizationId: uuid('organization_id').notNull(),
		name: text('name').notNull(),
		keyHash: text('key_hash').notNull(),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
		lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
		createdAt: createdAt(),
	},
	(table) => [
		// Pointing at the membership deletes a person's keys when they leave the organization.
		foreignKey({
			name: 'api_keys_membership_fk',
			columns: [table.userId, table.organizationId],
			foreignColumns: [memberships.userId, memberships.organizationId],
		}).onDelete('cascade'),
		uniqueIndex('api_keys_key_hash_unique').on(table.keyHash),
		index('api_keys_owner_index').on(table.userId, table.organizationId, table.createdAt),
		check('api_keys_name_not_blank', sql`btrim(${table.name}) <> ''`),
	],
);

export const outreachChannel = pgEnum('outreach_channel', [
	'instagram',
	'email',
	'phone',
	'in_person',
	'other',
]);

export const outreachDirection = pgEnum('outreach_direction', ['sent', 'received']);

export const outreachEntries = pgTable(
	'outreach_entries',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		organizationId: uuid('organization_id').notNull(),
		prospectId: uuid('prospect_id').notNull(),
		channel: outreachChannel('channel').notNull(),
		direction: outreachDirection('direction').notNull(),
		occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
		// The exact text sent or received; note holds the user's own comment.
		message: text('message'),
		note: text('note'),
		// Null once the user is deleted, so the history outlives the account.
		loggedBy: uuid('logged_by').references(() => users.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
	},
	(table) => [
		// Covering both columns stops an entry pointing at another organization's prospect.
		foreignKey({
			name: 'outreach_entries_prospect_fk',
			columns: [table.organizationId, table.prospectId],
			foreignColumns: [prospects.organizationId, prospects.id],
		}).onDelete('cascade'),
		index('outreach_entries_prospect_index').on(
			table.organizationId,
			table.prospectId,
			table.occurredAt,
			table.id,
		),
		check('outreach_entries_message_not_blank', sql`btrim(${table.message}) <> ''`),
		check('outreach_entries_note_not_blank', sql`btrim(${table.note}) <> ''`),
	],
);

export const loginAttempts = pgTable(
	'login_attempts',
	{
		keyHash: text('key_hash').primaryKey(),
		count: integer('count').notNull(),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
	},
	(table) => [index('login_attempts_expires_index').on(table.expiresAt)],
);
