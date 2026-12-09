import { env } from './config/env.js';
import { seedInMemoryDemoStaff } from './db/devSeed.js';
import { initDatabase } from './db/pool.js';
import { createApp } from './app.js';

async function main() {
  await initDatabase();
  if (!env.DATABASE_URL && process.env.NODE_ENV !== 'test') {
    await seedInMemoryDemoStaff();
  }
  const app = createApp();
  app.listen(env.PORT, () => {
    console.log(`backend-hce-service listening on port ${env.PORT}`);
  });
}

void main();
