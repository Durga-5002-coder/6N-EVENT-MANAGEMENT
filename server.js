/**
 * 6N EVENT MANAGEMENT — Express.js Backend Server
 * Serves the static Vanilla HTML5/CSS3/JS frontend from /public
 * and mounts RESTful /api/* endpoints backed by MongoDB or local JSON fallback.
 */

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { initDatabase, getStorageMode } from './data/store.js';
import eventsRouter from './routes/events.js';
import tasksRouter from './routes/tasks.js';
import vendorsRouter from './routes/vendors.js';
import scheduleRouter from './routes/schedule.js';
import expensesRouter from './routes/expenses.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, 'public');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Restrict CORS cleanly if CORS_ORIGIN is configured, otherwise reflect same-origin
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Origin not allowed by CORS'));
    },
  })
);

app.use(express.json({ limit: '256kb' }));

// Health check endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    application: '6N EVENT MANAGEMENT',
    storageMode: getStorageMode(),
  });
});

// Mount REST API routers
app.use('/api/events', eventsRouter);
app.use('/api/tasks', tasksRouter);
app.use('/api/vendors', vendorsRouter);
app.use('/api/schedule', scheduleRouter);
app.use('/api/expenses', expensesRouter);

// Return 404 JSON for unknown API paths
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Serve static frontend files
app.use(express.static(PUBLIC_DIR));

// Fallback to index.html for client-side navigation
app.get('*', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

// Centralized error handler (never expose internal stack traces)
app.use((err, _req, res, _next) => {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON request body.' });
  }
  console.error('[6N EVENT MANAGEMENT] Unhandled error:', err?.message || err);
  res.status(500).json({ error: 'Internal server error.' });
});

async function startServer() {
  await initDatabase();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[6N EVENT MANAGEMENT] Server running at http://localhost:${PORT} (${getStorageMode()} mode)`
    );
  });
}

startServer();
