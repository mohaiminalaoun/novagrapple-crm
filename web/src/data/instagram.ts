// Matches "@name", "name" and Instagram profile links, but not links to other sites.
const INSTAGRAM_HANDLE =
	/^(?:(?:https?:\/\/)?(?:www\.)?instagram\.com\/|@)?([a-z0-9._]{1,30})\/?(?:\?.*)?$/i;

export function instagramUsername(handle: string) {
	return INSTAGRAM_HANDLE.exec(handle.trim())?.[1]?.toLowerCase() ?? null;
}

export function instagramDmUrl(handle: string) {
	const username = instagramUsername(handle);
	return username && `https://ig.me/m/${username}`;
}

export const instagramTaggedUrl = (username: string) => `${instagramProfileUrl(username)}tagged/`;

export const instagramProfileUrl = (username: string) => `https://www.instagram.com/${username}/`;
