import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export type FakeRequest = { method: string; url: string; headers: IncomingHttpHeaders; body: string };

export type FakeReply = { status: number; body?: unknown; delayMs?: number; destroy?: boolean; location?: string };

/**
 * Servidor local que hace de Brevo en las pruebas. Nunca sale a internet: el mailer recibe su
 * dirección con la opción `endpoint`. Guarda cada petición para revisarla.
 */
export type FakeBrevo = {
  endpoint: string;
  requests: FakeRequest[];
  /** Respuesta a cada petición; por defecto 201 con un messageId. */
  reply: (request: FakeRequest, index: number) => FakeReply;
  close: () => Promise<void>;
};

export async function startFakeBrevo(): Promise<FakeBrevo> {
  const fake: FakeBrevo = {
    endpoint: '',
    requests: [],
    reply: () => ({ status: 201, body: { messageId: '<fake@example.test>' } }),
    close: () => Promise.resolve(),
  };

  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const request: FakeRequest = {
        method: req.method ?? '',
        url: req.url ?? '',
        headers: req.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      };
      fake.requests.push(request);
      const reply = fake.reply(request, fake.requests.length - 1);
      const send = () => {
        if (reply.destroy) {
          req.socket.destroy();
          return;
        }
        res.writeHead(reply.status, {
          'content-type': 'application/json',
          ...(reply.location ? { location: reply.location } : {}),
        });
        res.end(reply.body === undefined ? '' : typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body));
      };
      if (reply.delayMs) setTimeout(send, reply.delayMs);
      else send();
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  fake.endpoint = `http://127.0.0.1:${port}/v3/smtp/email`;
  fake.close = () =>
    new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
  return fake;
}
