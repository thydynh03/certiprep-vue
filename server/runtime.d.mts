import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { EventEmitter } from 'node:events';

export function createRuntime(options?: {
  databasePath?: string;
  postgresUrl?: string;
  publicOrigin?: string;
  staticDirectory?: string;
  telemetryOptions?: { endpoint?: string; structuredLogs?: boolean };
}): Promise<{ server: Server; stopRelay: () => void; closed: Promise<void> }>;

export function createApi(): Promise<{
  handle: (req: IncomingMessage, res: ServerResponse, pathname: string) => Promise<boolean>;
  attachRelay: (server: Pick<EventEmitter, 'on' | 'off'>) => () => void;
  close: () => Promise<void>;
}>;
