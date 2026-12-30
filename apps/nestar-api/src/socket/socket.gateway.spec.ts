import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import type { WebSocket, WebSocketServer } from 'ws';
import { SocketGateway } from './socket.gateway';

it('keeps responsive sockets, terminates stale ones and clears the heartbeat on shutdown', () => {
	vi.useFakeTimers();
	const gateway = new SocketGateway();
	const client = Object.assign(new EventEmitter(), { ping: vi.fn(), terminate: vi.fn() });
	const server = { clients: new Set([client]) } as unknown as WebSocketServer;
	Object.assign(gateway, { server });
	try {
		gateway.afterInit(server);
		gateway.handleConnection(client as unknown as WebSocket);
		vi.advanceTimersByTime(30_000);
		client.emit('pong');
		vi.advanceTimersByTime(30_000);
		expect(client.ping).toHaveBeenCalledTimes(2);
		expect(client.terminate).not.toHaveBeenCalled();
		vi.advanceTimersByTime(30_000);
		expect(client.terminate).toHaveBeenCalledOnce();
		gateway.onModuleDestroy();
		expect(vi.getTimerCount()).toBe(0);
	} finally {
		gateway.onModuleDestroy();
		vi.useRealTimers();
	}
});
