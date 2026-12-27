import {startHubWorker} from './localdino-hub-worker.mjs';
startHubWorker();
await import('./server.mjs');
