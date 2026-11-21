import path from 'node:path';
import { createApp } from './src/app.js';

const port = Number(process.env.PORT || 4321);
const dataDir = path.resolve(process.env.DAYBOOK_DATA_DIR || 'data');

const app = createApp({ dataDir, port });

// Bound to 127.0.0.1 only: your job search data is never reachable from the network.
app.server.listen(port, '127.0.0.1', () => {
  console.log(`Daybook is running at http://127.0.0.1:${port}`);
  console.log(`Data: ${dataDir}`);
  app.startAutoSync();
});
