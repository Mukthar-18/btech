import type { IncomingMessage, ServerResponse } from 'http';
import { getServerlessApp } from '../server.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const app = await getServerlessApp();
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    res.once('finish', done);
    res.once('close', done);
    app(req as never, res as never, (err?: unknown) => {
      if (err && !settled) {
        settled = true;
        reject(err);
        return;
      }
      done();
    });
  });
}
