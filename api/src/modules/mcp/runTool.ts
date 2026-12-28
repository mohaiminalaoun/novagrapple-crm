import type { CallToolResult } from '@modelcontextprotocol/server';
import { describeError, type Log } from '../../log.ts';

type ToolOutcome = { result: object } | { error: string };

export type RunTool = (tool: string, work: () => Promise<ToolOutcome>) => Promise<CallToolResult>;

function toolError(message: string): CallToolResult {
	return { isError: true, content: [{ type: 'text', text: message }] };
}

/** Logs each call without its input or output, which can hold contact details. */
export function createToolRunner(log: Log, requestId: string): RunTool {
	return async (tool, work) => {
		const startedAt = performance.now();
		const elapsed = () => Math.round(performance.now() - startedAt);
		try {
			const outcome = await work();
			const isRejected = 'error' in outcome;
			log('info', 'Tool called', {
				requestId,
				tool,
				durationMs: elapsed(),
				rejected: isRejected || undefined,
			});
			return isRejected
				? toolError(outcome.error)
				: { content: [{ type: 'text', text: JSON.stringify(outcome.result) }] };
		} catch (error) {
			log('error', 'Tool failed', {
				requestId,
				tool,
				durationMs: elapsed(),
				...describeError(error),
			});
			// The library would send the caller the database error, including the query.
			return toolError('Something went wrong. Try again.');
		}
	};
}
