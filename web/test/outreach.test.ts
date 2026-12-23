import assert from 'node:assert/strict';
import { test } from 'node:test';
import { instagramDmUrl } from '../src/data/instagram.ts';

test('a DM link is built only from something that can be an Instagram handle', () => {
	for (const handle of [
		'@Example.Alex',
		'example.alex',
		'https://www.instagram.com/example.alex/?hl=en',
	]) {
		assert.equal(instagramDmUrl(handle), 'https://ig.me/m/example.alex', handle);
	}
	for (const handle of ['', '@', 'tiktok.com/@alex', 'Alex Sample']) {
		assert.equal(instagramDmUrl(handle), null, handle);
	}
});
