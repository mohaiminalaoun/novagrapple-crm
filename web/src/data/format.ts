const DAY_MS = 24 * 60 * 60 * 1000;

const dayFormat = new Intl.DateTimeFormat('en-US', {
	weekday: 'short',
	month: 'short',
	day: 'numeric',
});

export type FollowUpStatus = 'late' | 'today' | 'later';

export function formatDay(date: string) {
	return dayFormat.format(new Date(`${date}T00:00:00`));
}

export function firstName(name: string) {
	return name.trim().split(/\s+/)[0]!;
}

export function initials(name: string) {
	const words = name.trim().split(/\s+/);
	const first = words[0]!;
	const last = words.length > 1 ? words.at(-1)! : '';
	return (first.charAt(0) + last.charAt(0)).toUpperCase();
}

export function followUpStatus(date: string, today: string): FollowUpStatus {
	if (date === today) {
		return 'today';
	}
	return date < today ? 'late' : 'later';
}

export function followUpLabel(date: string, today: string) {
	const status = followUpStatus(date, today);
	if (status === 'today') {
		return 'Today';
	}
	if (status === 'later') {
		return formatDay(date);
	}
	// Date-only strings parse as UTC, so clock changes cannot skew the count.
	const days = (Date.parse(today) - Date.parse(date)) / DAY_MS;
	return `${days} ${days === 1 ? 'day' : 'days'} late`;
}
