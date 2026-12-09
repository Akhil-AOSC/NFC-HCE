import { env } from './config/env.js';
import { initDatabase } from './db/pool.js';
import { createApp } from './app.js';

async function main() {
  await initDatabase();
  const app = createApp();
  app.listen(env.PORT, () => {
    console.log(`backend-hce-service listening on port ${env.PORT}`);
  });
}

void main();
