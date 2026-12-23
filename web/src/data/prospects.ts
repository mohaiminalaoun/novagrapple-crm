// Synthetic sample data only.
export const STAGES = ['New', 'Contacted', 'Replied', 'Interested', 'Won', 'Lost'] as const;

export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
	New: 'New',
	Contacted: 'Contacted',
	Replied: 'Replied',
	Interested: 'Interested',
	Won: 'Signed up',
	Lost: 'Not interested',
};

export interface Note {
	id: string;
	text: string;
	createdAt: string;
}

export interface Prospect {
	id: string;
	name: string;
	gym: string;
	gymId: string | null;
	city: string;
	handle: string;
	phone: string;
	email: string;
	stage: Stage;
	/** Local calendar date, YYYY-MM-DD */
	followUp: string | null;
	notes: Note[];
}

export function localDate(offsetDays = 0): string {
	const d = new Date();
	d.setDate(d.getDate() + offsetDays);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
