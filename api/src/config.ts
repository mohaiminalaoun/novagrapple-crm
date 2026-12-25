import { z } from 'zod';

const schema = z.object({
	DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
	HOST: z.string().min(1).default('127.0.0.1'),
	PORT: z.coerce.number().int().min(1).max(65535).default(3002),
	TRUSTED_PROXY_COUNT: z.coerce.number().int().min(0).max(5).default(0),
});

export const config = schema.parse(process.env);
