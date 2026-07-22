const socket = io();
const phoneClientsEl = document.getElementById('clients-phone');
const dashboardClientsEl = document.getElementById('clients-dashboard');
const phoneLabelEl = document.getElementById('phone-label');
const phoneStateEl = document.getElementById('phone-state');
const motionEl = document.getElementById('motion');
const speedEl = document.getElementById('speed');
const statusEl = document.getElementById('status');
const coordsEl = document.getElementById('coords');
const accuracyEl = document.getElementById('accuracy');
const alertEl = document.getElementById('alert');

let lastRenderedState = null;

const applyState = state => {
  lastRenderedState = state;
  phoneClientsEl.textContent = String(state.connected?.phone ?? 0);
  dashboardClientsEl.textContent = String(state.connected?.dashboard ?? 0);
  phoneLabelEl.textContent = state.phones?.length
    ? state.phones.map(phone => `${phone.label}${phone.tracking ? ' (tracking)' : ''}`).join(', ')
    : 'None';
  phoneStateEl.textContent = state.phones?.length
    ? state.phones.some(phone => phone.tracking)
      ? 'Connected and tracking'
      : 'Connected, waiting for tracking'
    : 'Waiting';
  motionEl.textContent = state.phone?.motion != null ? `${Number(state.phone.motion).toFixed(2)} m/s²` : '-- m/s²';
  speedEl.textContent = state.phone?.speed != null ? `${Number(state.phone.speed).toFixed(2)} m/s` : '-- m/s';
  coordsEl.textContent = state.phone?.latitude != null
    ? `${Number(state.phone.latitude).toFixed(5)}°, ${Number(state.phone.longitude).toFixed(5)}°`
    : '--°';
  accuracyEl.textContent = state.phone?.accuracy != null ? `${Number(state.phone.accuracy).toFixed(2)} m` : '-- m';

  if (state.lastUpdateAt) {
    statusEl.textContent = `Receiving data ${Math.round((Date.now() - state.lastUpdateAt) / 1000)} s ago`;
  } else if (state.connected?.phone > 0) {
    statusEl.textContent = 'Phone connected, waiting for tracking';
  } else {
    statusEl.textContent = 'Waiting for phone connection';
  }

  if (!state.phone) {
    alertEl.textContent = 'No crash detected yet.';
    alertEl.classList.remove('hot');
  }
};

const render = applyState;

const refreshState = async () => {
  try {
    const response = await fetch('/api/state', { cache: 'no-store' });
    if (!response.ok) return;
    const state = await response.json();
    applyState(state);
  } catch {
    if (lastRenderedState) applyState(lastRenderedState);
  }
};

socket.on('state', render);
socket.on('crash', crash => {
  alertEl.textContent = `${crash.level.toUpperCase()} crash alert at ${new Date(crash.receivedAt).toLocaleTimeString()}`;
  alertEl.classList.add('hot');
});

socket.on('connect', () => {
  socket.emit('register', 'dashboard');
  socket.emit('sync-state');
  refreshState();
  statusEl.textContent = 'Connected';
  alertEl.classList.remove('hot');
});

refreshState();
setInterval(refreshState, 1500);
