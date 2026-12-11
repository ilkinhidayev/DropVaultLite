import { buildPaymentsApp } from './app.js';

const port = Number(process.env.PORT ?? 4000);
const publicUrl = process.env.PUBLIC_URL ?? `http://localhost:${port}`;

const app = buildPaymentsApp({ publicUrl, logger: true });

process.on('SIGTERM', () => void app.close().then(() => process.exit(0)));
process.on('SIGINT', () => void app.close().then(() => process.exit(0)));

await app.listen({ port, host: '0.0.0.0' });
