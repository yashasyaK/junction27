import 'dotenv/config';
import { createServer } from 'node:http';
import cors from 'cors';
import express from 'express';
import mongoose from 'mongoose';
import { Server as SocketIOServer } from 'socket.io';
import Factory from './models/Factory.js';
import factoriesRouter from './routes/factories.js';
import inventoryRouter from './routes/inventory.js';
import sosRouter from './routes/sos.js';
import demoRouter from './routes/demo.js';

const app = express();
const httpServer = createServer(app);
const port = Number(process.env.PORT) || 5001;
const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
const io = new SocketIOServer(httpServer, {
  cors: { origin: clientUrl, methods: ['GET', 'POST', 'PATCH'] },
});

app.set('io', io);

app.disable('x-powered-by');
app.use(
  cors({
    origin: clientUrl,
    methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
  })
);
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', async (_req, res) => {
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || '';
  const geminiConfigured = Boolean(
    geminiApiKey &&
    geminiApiKey !== 'replace_with_your_key' &&
    !/^replace[_-]/i.test(geminiApiKey)
  );
  let dbConnected = false;
  let factoryCount = 0;

  if (mongoose.connection.readyState === 1) {
    try {
      await mongoose.connection.db.admin().ping();
      dbConnected = true;
      factoryCount = await Factory.countDocuments({});
    } catch {
      dbConnected = false;
      factoryCount = 0;
    }
  }

  res.json({ dbConnected, geminiConfigured, factoryCount });
});
app.use('/api/factories', factoriesRouter);
app.use('/api/inventory', inventoryRouter);
app.use('/api/sos', sosRouter);
app.use('/api/demo', demoRouter);

app.use((error, _req, res, _next) => {
  console.error('Request failed:', error.message);
  res.status(500).json({ error: 'Internal server error' });
});

io.on('connection', (socket) => {
  socket.on('JOIN_FACTORY', async (payload) => {
    const factoryId = typeof payload === 'string' ? payload : payload?.factoryId;
    if (typeof factoryId !== 'string' || !mongoose.Types.ObjectId.isValid(factoryId)) {
      socket.emit('SOCKET_ERROR', { error: 'A valid factoryId is required to join a room.' });
      return;
    }

    try {
      const factoryExists = await Factory.exists({ _id: new mongoose.Types.ObjectId(factoryId) });
      if (!factoryExists) {
        socket.emit('SOCKET_ERROR', { error: 'Factory room not found.' });
        return;
      }
      for (const room of socket.rooms) {
        if (room !== socket.id) await socket.leave(room);
      }
      await socket.join(factoryId);
      socket.emit('FACTORY_JOINED', { factoryId });
    } catch {
      socket.emit('SOCKET_ERROR', { error: 'Could not join the factory room.' });
    }
  });
});

async function start() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is required. Copy server/.env.example to server/.env and configure it.');
  }

  await mongoose.connect(process.env.MONGO_URI, {
    autoIndex: process.env.NODE_ENV !== 'production',
  });

  httpServer.listen(port, () => {
    console.log(`SpareRadar API listening on port ${port}`);
  });
}

start().catch((error) => {
  console.error('Could not start SpareRadar API:', error.message);
  process.exitCode = 1;
});
