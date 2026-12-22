// In-memory store: changes reset on refresh. Replaced by API calls once the backend exists.
import { useSyncExternalStore } from 'react';
import { prospects as seed, type Prospect } from './prospects';

let prospects: Prospect[] = seed;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function useProspects() {
	return useSyncExternalStore(subscribe, () => prospects);
}

function update(id: string, change: (p: Prospect) => Prospect) {
	prospects = prospects.map((p) => (p.id === id ? change(p) : p));
	listeners.forEach((listener) => listener());
}

export function addProspect(details: Omit<Prospect, 'id' | 'followUp' | 'notes'>) {
	const id = crypto.randomUUID();
	prospects = [{ ...details, id, followUp: null, notes: [] }, ...prospects];
	listeners.forEach((listener) => listener());
	return id;
}

export function setFollowUp(id: string, followUp: string | null) {
	update(id, (p) => ({ ...p, followUp }));
}

export function addNote(id: string, text: string) {
	const note = {
		id: crypto.randomUUID(),
		text,
		createdAt: new Date().toISOString(),
	};
	update(id, (p) => ({ ...p, notes: [note, ...p.notes] }));
}
