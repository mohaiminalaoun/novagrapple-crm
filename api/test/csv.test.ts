import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toCsv } from '../src/modules/exports/csv.ts';

test('commas, quotes and line breaks stay inside one field', () => {
	assert.equal(
		toCsv(['Name', 'Message'], [['Sample, Alex', 'He said "hi"\nthen left']]),
		'"Name","Message"\r\n"Sample, Alex","He said ""hi""\nthen left"\r\n',
	);
});

test('an empty value is an empty field', () => {
	assert.equal(toCsv(['A', 'B'], [[null, '']]), '"A","B"\r\n"",""\r\n');
});

test('text that a spreadsheet would run as a formula is made plain text', () => {
	for (const text of ['=1+1', '+1 555 010 0000', '-1', '@SUM(1)', '\t=1+1', ' =1+1']) {
		assert.equal(toCsv(['A'], [[text]]), `"A"\r\n"'${text}"\r\n`);
	}
	assert.equal(toCsv(['A'], [['1 = 1']]), '"A"\r\n"1 = 1"\r\n');
});
