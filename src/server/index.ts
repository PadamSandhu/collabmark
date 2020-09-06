import * as http from 'http';
import * as path from 'path';
import { WorkspaceStore } from './store';
import { createApp } from './app';
import { CollaborationHub } from './ws-hub';

export interface ServerInstance {
  server: http.Server;
  store: WorkspaceStore;
  hub: CollaborationHub;
  port: number;
  close: () => Promise<void>;
}

export async function startServer(options: {
  port?: number;
  dbPath?: string;
} = {}): Promise<ServerInstance> {
  const dbPath =
    options.dbPath ||
    process.env.COLLABMARK_DB ||
    path.join(process.cwd(), 'collabmark.sqlite');
  const port =
    options.port !== undefined
      ? options.port
      : Number(process.env.PORT || 4100);

  const store = await WorkspaceStore.open(dbPath);
  let hub: CollaborationHub | null = null;
  const app = createApp(store, () => hub);
  const server = http.createServer(app);
  hub = new CollaborationHub(server, store);

  await new Promise<void>((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  const boundPort = typeof addr === 'object' && addr ? addr.port : port;

  const close = async () => {
    if (hub) {
      await hub.close();
    }
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    store.close();
  };

  return { server, store, hub, port: boundPort, close };
}

if (require.main === module) {
  startServer()
    .then((instance) => {
      process.stdout.write(
        `collabmark listening on http://127.0.0.1:${instance.port}\n`
      );
      const shutdown = () => {
        instance
          .close()
          .then(() => process.exit(0))
          .catch(() => process.exit(1));
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      process.stderr.write(`Failed to start server: ${err.message}\n`);
      process.exit(1);
    });
}
