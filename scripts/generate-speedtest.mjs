import { mkdir, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';

const publicDir = new URL('../public/', import.meta.url);
await mkdir(publicDir, { recursive: true });
// Random bytes prevent compression from inflating the measured throughput.
await writeFile(new URL('speedtest.bin', publicDir), randomBytes(8 * 1024 * 1024));
await writeFile(new URL('speedtest-ping.txt', publicDir), 'ping\n');
console.log('Generated public/speedtest.bin (8 MiB) and speedtest-ping.txt.');
