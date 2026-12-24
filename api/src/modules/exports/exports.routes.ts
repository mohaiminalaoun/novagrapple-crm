import { Router, type Response } from 'express';
import { requireAuth } from '../auth/auth.middleware.ts';
import type { AuthService } from '../auth/auth.service.ts';
import { toCsv, type CsvValue } from './csv.ts';
import type { ExportRepository } from './exports.repository.ts';

// The wording the web app shows.
const STAGES = {
	new: 'New',
	contacted: 'Contacted',
	replied: 'Replied',
	interested: 'Interested',
	won: 'Signed up',
	lost: 'Not interested',
};
const CHANNELS = {
	instagram: 'Instagram',
	email: 'Email',
	phone: 'Phone',
	in_person: 'In person',
	other: 'Other',
};
const DIRECTIONS = { sent: 'Sent', received: 'Received' };

const INSTAGRAM_HANDLE =
	/^(?:(?:https?:\/\/)?(?:www\.)?instagram\.com\/|@)?([a-z0-9._]{1,30})\/?(?:\?.*)?$/i;

// A link is clickable in a sheet, and unlike "@name" cannot be read as a formula.
function instagramLink(handle: string | null) {
	const username = handle && INSTAGRAM_HANDLE.exec(handle.trim())?.[1]?.toLowerCase();
	return username ? `https://www.instagram.com/${username}/` : handle;
}

function utcTime(date: Date) {
	return date.toISOString().slice(0, 16).replace('T', ' ');
}

function sendCsv(res: Response, fileName: string, headers: string[], rows: CsvValue[][]) {
	res.set('Cache-Control', 'no-store');
	res.attachment(fileName);
	res.type('text/csv').send(toCsv(headers, rows));
}

export function createExportRouter(authService: AuthService, exportRepository: ExportRepository) {
	const router = Router();
	router.use(requireAuth(authService));

	router.get('/prospects.csv', async (_req, res) => {
		const prospects = await exportRepository.allProspects(res.locals.auth.organizationId);
		sendCsv(
			res,
			'prospects.csv',
			[
				'Name',
				'Instagram',
				'Phone',
				'Email',
				'Gym',
				'City',
				'Stage',
				'Next follow-up',
				'Do not contact',
				'Added (UTC)',
			],
			prospects.map((prospect) => [
				prospect.name,
				instagramLink(prospect.handle),
				prospect.phone,
				prospect.email,
				prospect.gym,
				prospect.city,
				STAGES[prospect.stage],
				prospect.followUpOn,
				prospect.doNotContact ? 'Yes' : 'No',
				utcTime(prospect.createdAt),
			]),
		);
	});

	router.get('/messages.csv', async (_req, res) => {
		const messages = await exportRepository.allMessages(res.locals.auth.organizationId);
		sendCsv(
			res,
			'messages.csv',
			[
				'Prospect',
				'Instagram',
				'Phone',
				'Email',
				'When (UTC)',
				'Channel',
				'Direction',
				'Message',
				'Note',
				'Logged by',
			],
			messages.map((entry) => [
				entry.prospect,
				instagramLink(entry.handle),
				entry.phone,
				entry.email,
				utcTime(entry.occurredAt),
				CHANNELS[entry.channel],
				DIRECTIONS[entry.direction],
				entry.message,
				entry.note,
				entry.loggedBy,
			]),
		);
	});

	router.get('/gyms.csv', async (_req, res) => {
		const gyms = await exportRepository.allGyms(res.locals.auth.organizationId);
		sendCsv(
			res,
			'gyms.csv',
			['Gym', 'City', 'Instagram', 'Added (UTC)'],
			gyms.map((gym) => [
				gym.name,
				gym.city,
				instagramLink(gym.handle),
				utcTime(gym.createdAt),
			]),
		);
	});

	return router;
}
