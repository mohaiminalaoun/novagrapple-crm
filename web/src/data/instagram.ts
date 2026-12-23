// Matches "@name", "name" and Instagram profile links, but not links to other sites.
const INSTAGRAM_HANDLE =
	/^(?:(?:https?:\/\/)?(?:www\.)?instagram\.com\/|@)?([a-z0-9._]{1,30})\/?(?:\?.*)?$/i;

export function instagramDmUrl(handle: string) {
	const username = INSTAGRAM_HANDLE.exec(handle.trim())?.[1];
	return username ? `https://ig.me/m/${username.toLowerCase()}` : null;
}
