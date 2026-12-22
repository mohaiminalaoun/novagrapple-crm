// Synthetic sample data only. Replaced by API calls once the backend exists.
export const STAGES = ['New', 'Contacted', 'Replied', 'Interested', 'Won', 'Lost'] as const;

export type Stage = (typeof STAGES)[number];

export interface Note {
	id: string;
	text: string;
	createdAt: string;
}

export interface Prospect {
	id: string;
	name: string;
	gym: string;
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

export const prospects: Prospect[] = [
	{
		id: '1',
		name: 'Alex Sample',
		gym: 'Example Grappling Club',
		city: 'Fairfax, VA',
		handle: '@example_alex',
		phone: '',
		email: '',
		stage: 'Contacted',
		followUp: localDate(-2),
		notes: [],
	},
	{
		id: '2',
		name: 'Jordan Placeholder',
		gym: 'Demo BJJ Academy',
		city: 'Arlington, VA',
		handle: '@example_jordan',
		phone: '',
		email: '',
		stage: 'Replied',
		followUp: localDate(0),
		notes: [],
	},
	{
		id: '3',
		name: 'Sam Testerson',
		gym: 'Independent',
		city: 'Reston, VA',
		handle: '@example_sam',
		phone: '',
		email: '',
		stage: 'New',
		followUp: null,
		notes: [],
	},
	{
		id: '4',
		name: 'Riley Mock',
		gym: 'Sample Jiu-Jitsu',
		city: 'Alexandria, VA',
		handle: '@example_riley',
		phone: '',
		email: '',
		stage: 'Interested',
		followUp: localDate(3),
		notes: [],
	},
	{
		id: '5',
		name: 'Casey Fixture',
		gym: 'Placeholder MMA',
		city: 'Vienna, VA',
		handle: '@example_casey',
		phone: '',
		email: '',
		stage: 'Won',
		followUp: null,
		notes: [],
	},
];
