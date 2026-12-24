import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OutreachEntry } from '../src/api/outreach.ts';
import { entryChanges, toDraft } from '../src/data/entryEdit.ts';

const entry: OutreachEntry = {
	id: '1',
	channel: 'instagram',
	direction: 'sent',
	occurredAt: '2026-01-02T10:30:45.123Z',
	message: 'Helo Jordan',
	note: null,
	loggedByName: 'Sample User',
};

test('an untouched message has no changes, even though the input drops seconds', () => {
	assert.deepEqual(entryChanges(entry, toDraft(entry)), {});
});

test('only the edited fields are sent', () => {
	const draft = toDraft(entry);
	assert.deepEqual(entryChanges(entry, { ...draft, message: ' Hello Jordan ' }), {
		message: 'Hello Jordan',
	});
	assert.deepEqual(entryChanges(entry, { ...draft, channel: 'email', direction: 'received' }), {
		channel: 'email',
		direction: 'received',
	});
	assert.deepEqual(entryChanges(entry, { ...draft, message: '' }), { message: '' });
});

test('an edited time is read as local time', () => {
	assert.deepEqual(entryChanges(entry, { ...toDraft(entry), when: '2026-01-03T09:15' }), {
		occurredAt: new Date(2026, 0, 3, 9, 15).toISOString(),
	});
});
