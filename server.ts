import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import authRoutes from './src/routes/auth.ts';
import usersRoutes from './src/routes/users.ts';
import teamsRoutes from './src/routes/teams.ts';
import projectsRoutes from './src/routes/projects.ts';
import milestonesRoutes from './src/routes/milestones.ts';
import documentsRoutes from './src/routes/documents.ts';
import feedbackRoutes from './src/routes/feedback.ts';
import vivasRoutes from './src/routes/vivas.ts';
import evaluationsRoutes from './src/routes/evaluations.ts';
import reportsRoutes from './src/routes/reports.ts';

const app = express();
const PORT = 3000;

app.set('trust proxy', true);
app.use(express.json({ limit: '2mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Modular SPLMS REST API routes
app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/teams', teamsRoutes);
app.use('/api/projects', projectsRoutes);
app.use('/api/milestones', milestonesRoutes);
app.use('/api/documents', documentsRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/vivas', vivasRoutes);
app.use('/api/evaluations', evaluationsRoutes);
app.use('/api/reports', reportsRoutes);

// Catch-all for unknown /api routes
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ProjTrack server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
