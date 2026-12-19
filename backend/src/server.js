import 'dotenv/config';
import http from 'http';
import app from './server/index.js';
import { initProductSearch } from './services/products/search/product-search.js';
import { startNotificationWorker } from './services/notifications/notification-service.js';

const port = process.env.PORT || 3000;

const server = http.createServer({ maxHeaderSize: 32768 }, app);

server.timeout = 120000;
server.keepAliveTimeout = 120000;
server.headersTimeout = 120000;

// Build the Elasticsearch index before accepting requests; if Elasticsearch is
// not configured/reachable the API keeps working with PostgreSQL search.
initProductSearch()
  .catch((error) => {
    console.warn(`[search] Inisialisasi Elasticsearch gagal: ${error.message}`);
  })
  .finally(() => {
    server.listen(port, () => {
      console.log(`Server is running on port ${port}`);
      startNotificationWorker();
    });
  });