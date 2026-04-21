const express = require('express');

const dotenv = require('dotenv');
const cors = require('cors');

const http = require('http');
const socketService = require('./socket');

dotenv.config();

const app = express();
const server = http.createServer(app);

// Initialize Socket.io
const io = socketService.init(server);

app.use(cors({
  origin: process.env.CLIENT_URL || '*',
  credentials: true
}));
app.use(express.json());

// Health check for Render
app.get('/healthz', (req, res) => res.status(200).send('OK'));

// Make io available in request
app.use((req, res, next) => {
  if (req.path.includes('socket.io')) {
    console.log(`[Socket.io HTTP] ${req.method} ${req.url}`);
  }
  next();
});

app.use((req, res, next) => {
  req.io = io;
  req.socketService = socketService;
  next();
});

const prisma = require('./db');

prisma.$connect()
  .then(() => console.log('PostgreSQL connected via Prisma'))
  .catch(err => {
    console.error('PostgreSQL connection error:', err);
    process.exit(1);
  });

app.use('/uploads', express.static('uploads'));

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/contacts', require('./routes/contacts'));
app.use('/api/conversations', require('./routes/conversations'));
app.use('/api/messages', require('./routes/messages'));

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`Server started on port ${PORT}`);
  const fs = require('fs');
  fs.appendFileSync('server_debug.txt', `Server started at ${new Date().toISOString()}\n`);
});


