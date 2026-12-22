const dateFormat = new Intl.DateTimeFormat('en-US', {
	month: 'short',
	day: 'numeric',
});

export function followUpLabel(date: string, today: string) {
	if (date === today) {
		return 'Today';
	}
	const label = dateFormat.format(new Date(`${date}T00:00:00`));
	return date < today ? `Overdue · ${label}` : label;
}
