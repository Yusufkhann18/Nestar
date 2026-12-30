import { Logger } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit } from '@nestjs/websockets';
import type { WebSocket, WebSocketServer as Server } from 'ws';

@WebSocketGateway({ path: '/', maxPayload: 8192, perMessageDeflate: false })
export class SocketGateway
	implements OnGatewayInit<Server>, OnGatewayConnection<WebSocket>, OnGatewayDisconnect, OnModuleDestroy
{
	private readonly logger = new Logger(SocketGateway.name);
	private readonly awaitingPong = new WeakSet<WebSocket>();
	private heartbeat?: NodeJS.Timeout;

	@WebSocketServer()
	private server: Server;

	afterInit(server: Server): void {
		this.logger.log('WebSocket ready');
		this.heartbeat = setInterval(() => {
			for (const client of server.clients) {
				if (this.awaitingPong.has(client)) {
					client.terminate();
					continue;
				}
				this.awaitingPong.add(client);
				client.ping();
			}
		}, 30_000);
		this.heartbeat.unref();
	}

	handleConnection(client: WebSocket): void {
		client.on('pong', () => this.awaitingPong.delete(client));
		this.logger.log(`Connected: ${this.server.clients.size} sockets`);
	}

	handleDisconnect(): void {
		this.logger.log(`Disconnected: ${this.server.clients.size} sockets`);
	}

	@SubscribeMessage('message')
	handleMessage(): string {
		return 'Hello world!';
	}

	@SubscribeMessage('presence')
	presence() {
		return { event: 'presence', data: { connections: this.server.clients.size } };
	}

	onModuleDestroy(): void {
		clearInterval(this.heartbeat);
	}
}
