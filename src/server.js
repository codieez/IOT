import express from 'express';
import http from 'node:http';
import { Server } from 'socket.io';

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const state = {
  connected: {
    phone: 0,
    dashboard: 0
  },
  phones: [],
  phone: null,
  lastCrash: null,
  lastUpdateAt: null
};

app.use(express.static('public'));

app.get('/api/state', (_req, res) => res.json(state));

const emitState = socket => {
  socket.emit('state', state);
};

const upsertPhoneSession = (socket, patch = {}) => {
  const label = socket.data.label || patch.label || `phone-${socket.id.slice(0, 6)}`;
  socket.data.label = label;

  const existing = state.phones.find(phone => phone.id === socket.id);
  const nextPhone = {
    id: socket.id,
    label,
    connectedAt: existing?.connectedAt || Date.now(),
    tracking: patch.tracking ?? existing?.tracking ?? false,
    lastSeenAt: Date.now(),
    userAgent: patch.userAgent || existing?.userAgent || null
  };

  state.phones = state.phones.filter(phone => phone.id !== socket.id);
  state.phones.push(nextPhone);
  return nextPhone;
};

io.on('connection', socket => {
  emitState(socket);

  socket.on('sync-state', () => {
    emitState(socket);
  });

  socket.on('register', payload => {
    const role = typeof payload === 'string' ? payload : payload?.role;
    socket.data.role = role === 'phone' ? 'phone' : 'dashboard';
    state.connected[socket.data.role] += 1;

    if (socket.data.role === 'phone') {
      const label = typeof payload === 'object' && payload?.label ? String(payload.label) : `phone-${socket.id.slice(0, 6)}`;
      socket.data.label = label;
      upsertPhoneSession(socket, { label, tracking: false, userAgent: payload?.userAgent || null });
    }

    emitState(socket);
    io.emit('state', state);
  });

  socket.on('presence', payload => {
    if (socket.data.role !== 'phone') return;
    upsertPhoneSession(socket, {
      tracking: Boolean(payload?.tracking),
      userAgent: payload?.userAgent || null
    });

    emitState(socket);
    io.emit('state', state);
  });

  socket.on('sensor', data => {
    state.phone = {
      ...state.phone,
      ...data,
      label: socket.data.label || null,
      socketId: socket.id,
      receivedAt: Date.now()
    };
    state.lastUpdateAt = state.phone.receivedAt;

    upsertPhoneSession(socket, { tracking: true });

    const motion = Number(data.motion ?? 0);
    const speed = Number(data.speed ?? 0);
    if (motion > 22 && speed > 5) {
      state.lastCrash = {
        ...state.phone,
        level: motion > 35 ? 'critical' : 'warning'
      };
      io.emit('crash', state.lastCrash);
    }

    emitState(socket);
    io.emit('state', state);
  });

  socket.on('sensor-stop', () => {
    state.phone = null;
    state.lastUpdateAt = null;
    state.lastCrash = null;
    upsertPhoneSession(socket, { tracking: false });
    emitState(socket);
    io.emit('state', state);
  });

  socket.on('disconnect', () => {
    const role = socket.data.role || 'dashboard';
    state.connected[role] = Math.max(0, state.connected[role] - 1);
    if (socket.data.role === 'phone') {
      state.phones = state.phones.filter(phone => phone.id !== socket.id);
      if (state.phone?.socketId === socket.id) {
        state.phone = null;
        state.lastUpdateAt = null;
        state.lastCrash = null;
      }
    }
    io.emit('state', state);
  });
});

const port = process.env.PORT || 3000;
server.listen(port, () => {
  console.log(`IOT dashboard running on http://localhost:${port}`);
});