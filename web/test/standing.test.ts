import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suggestFollowUp, suggestStage } from '../src/data/standing.ts';

test('the suggested stage only moves a prospect forward', () => {
	assert.equal(suggestStage('New', 'sent'), 'Contacted');
	assert.equal(suggestStage('New', 'received'), 'Replied');
	assert.equal(suggestStage('Contacted', 'received'), 'Replied');
	assert.equal(suggestStage('Interested', 'sent'), 'Interested');
	assert.equal(suggestStage('Interested', 'received'), 'Interested');
	assert.equal(suggestStage('Lost', 'received'), 'Lost');
});

const followUp = {
	current: '2026-03-10',
	direction: 'sent',
	currentStage: 'Contacted',
	nextStage: 'Contacted',
	occurredOn: '2026-03-10',
} as const;

test('a sent message replaces a due or overdue follow-up with one 3 days later', () => {
	assert.equal(suggestFollowUp(followUp), '2026-03-13');
	assert.equal(suggestFollowUp({ ...followUp, occurredOn: '2026-03-11' }), '2026-03-14');
});

test('a sent message suggests a follow-up when none is set, across a month end', () => {
	const none = { ...followUp, current: null };
	assert.equal(suggestFollowUp({ ...none, occurredOn: '2026-12-30' }), '2027-01-02');
	assert.equal(suggestFollowUp({ ...none, occurredOn: '' }), '');
	assert.equal(suggestFollowUp({ ...none, direction: 'received' }), '');
});

test('no follow-up is suggested for a prospect already won or lost', () => {
	const lost = { ...followUp, currentStage: 'Lost', nextStage: 'Lost' } as const;
	assert.equal(suggestFollowUp({ ...lost, current: null }), '');
	assert.equal(suggestFollowUp(lost), '');
});

test('an upcoming or unanswered follow-up is kept', () => {
	assert.equal(suggestFollowUp({ ...followUp, occurredOn: '2026-03-09' }), '2026-03-10');
	assert.equal(suggestFollowUp({ ...followUp, direction: 'received' }), '2026-03-10');
});

test('logging an older message keeps a follow-up that became due after it', () => {
	assert.equal(suggestFollowUp({ ...followUp, occurredOn: '2026-03-03' }), '2026-03-10');
});

test('the follow-up is kept until the date of an earlier message is chosen', () => {
	assert.equal(suggestFollowUp({ ...followUp, occurredOn: '' }), '2026-03-10');
});

test('marking a prospect won or lost clears the follow-up', () => {
	const upcoming = { ...followUp, occurredOn: '2026-03-01' };
	assert.equal(suggestFollowUp({ ...upcoming, nextStage: 'Won' }), '');
	assert.equal(suggestFollowUp({ ...upcoming, nextStage: 'Lost' }), '');
});
