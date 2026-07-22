const socket = io();
const status = document.getElementById('status');
const motionEl = document.getElementById('motion');
const speedEl = document.getElementById('speed');
const latEl = document.getElementById('lat');
const lngEl = document.getElementById('lng');
const accuracyEl = document.getElementById('accuracy');
const startBtn = document.getElementById('start');
const stopBtn = document.getElementById('stop');

const state = {
  active: false,
  motionListener: null,
  watchId: null,
  lastMotion: 0,
  filteredMotion: 0,
  motionBaselineSamples: [],
  motionBaseline: 0,
  locationTrail: [],
  lastLocation: null,
  lastSpeed: null,
  lastAccuracy: null,
  clientLabel: null,
  presenceTimer: null
};

const setStatus = text => {
  status.textContent = text;
};

const haversineMeters = (a, b) => {
  const toRad = value => (value * Math.PI) / 180;
  const earthRadius = 6371000;
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const latDelta = toRad(b.latitude - a.latitude);
  const lngDelta = toRad(b.longitude - a.longitude);
  const sinLat = Math.sin(latDelta / 2);
  const sinLng = Math.sin(lngDelta / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(h)));
};

const formatSpeed = value => `${value.toFixed(2)} m/s`;
const formatAcceleration = value => `${value.toFixed(2)} m/s²`;
const formatDegrees = value => `${value.toFixed(5)}°`;
const formatMeters = value => `${value.toFixed(2)} m`;

const getClientLabel = () => {
  const existing = localStorage.getItem('iot-phone-label');
  if (existing) return existing;
  const label = `Android-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  localStorage.setItem('iot-phone-label', label);
  return label;
};

const emitSensor = () => {
  if (!state.active || !state.lastLocation) return;
  socket.emit('sensor', {
    motion: Number(state.filteredMotion.toFixed(2)),
    speed: state.lastSpeed == null ? null : Number(state.lastSpeed.toFixed(2)),
    latitude: Number(state.lastLocation.latitude.toFixed(5)),
    longitude: Number(state.lastLocation.longitude.toFixed(5)),
    accuracy: Number(state.lastLocation.accuracy.toFixed(2))
  });
};

const emitPresence = () => {
  socket.emit('presence', {
    tracking: state.active,
    label: getClientLabel(),
    userAgent: navigator.userAgent
  });
};

const start = async () => {
  if (state.active) return;
  setStatus('Starting...');
  if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
    const motionPermission = await DeviceMotionEvent.requestPermission();
    if (motionPermission !== 'granted') throw new Error('Motion permission denied');
  }

  state.active = true;
  startBtn.disabled = true;
  stopBtn.disabled = false;
  state.clientLabel = getClientLabel();
  emitPresence();

  if (state.presenceTimer) clearInterval(state.presenceTimer);
  state.presenceTimer = setInterval(emitPresence, 5000);

  state.motionListener = event => {
    const acc = event.acceleration || event.accelerationIncludingGravity;
    const x = acc?.x ?? 0;
    const y = acc?.y ?? 0;
    const z = acc?.z ?? 0;
    const rawMotion = Math.sqrt(x * x + y * y + z * z);
    if (state.motionBaselineSamples.length < 20) {
      state.motionBaselineSamples.push(rawMotion);
      state.motionBaseline = state.motionBaselineSamples.reduce((sum, value) => sum + value, 0) / state.motionBaselineSamples.length;
    }

    const stableMotion = Math.max(0, rawMotion - state.motionBaseline);
    state.filteredMotion = state.filteredMotion * 0.85 + stableMotion * 0.15;
    if (state.filteredMotion < 0.05) state.filteredMotion = 0;
    if (Math.abs(state.filteredMotion - state.lastMotion) < 0.02) return;
    state.lastMotion = state.filteredMotion;
    motionEl.textContent = formatAcceleration(state.filteredMotion);
    emitSensor();
  };

  window.addEventListener('devicemotion', state.motionListener, { passive: true });

  if ('geolocation' in navigator) {
    state.watchId = navigator.geolocation.watchPosition(
      position => {
        const { latitude, longitude, speed } = position.coords;
        const nextLocation = {
          latitude,
          longitude,
          accuracy: position.coords.accuracy ?? 0
        };

        const gpsSpeed = speed != null && speed >= 0 ? speed : null;
        state.locationTrail.push({ ...nextLocation, timestamp: position.timestamp });
        if (state.locationTrail.length > 6) state.locationTrail.shift();

        let derivedSpeed = null;
        if (state.locationTrail.length >= 3) {
          const first = state.locationTrail[0];
          const last = state.locationTrail[state.locationTrail.length - 1];
          const elapsedSeconds = Math.max(1, (last.timestamp - first.timestamp) / 1000);
          const distanceMeters = haversineMeters(first, last);
          const candidateSpeed = distanceMeters / elapsedSeconds;
          derivedSpeed = Number.isFinite(candidateSpeed) ? candidateSpeed : null;
        }

        const currentSpeed = Math.max(gpsSpeed ?? 0, derivedSpeed ?? 0);
        if (currentSpeed >= 0.25) {
          state.lastSpeed = currentSpeed;
        } else {
          state.lastSpeed = 0;
        }
        state.lastAccuracy = nextLocation.accuracy;

        state.lastLocation = {
          ...nextLocation,
          timestamp: position.timestamp
        };

        latEl.textContent = formatDegrees(latitude);
        lngEl.textContent = formatDegrees(longitude);
        accuracyEl.textContent = formatMeters(nextLocation.accuracy);
        speedEl.textContent = state.lastSpeed == null ? '--' : formatSpeed(state.lastSpeed);
        emitSensor();
        setStatus('Tracking live');
      },
      () => setStatus('Location permission denied'),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  } else {
    setStatus('Geolocation not supported');
  }
};

const stop = () => {
  if (!state.active) return;
  state.active = false;

  if (state.motionListener) {
    window.removeEventListener('devicemotion', state.motionListener);
    state.motionListener = null;
  }

  if (state.watchId != null && 'geolocation' in navigator) {
    navigator.geolocation.clearWatch(state.watchId);
    state.watchId = null;
  }

  state.lastMotion = 0;
  state.filteredMotion = 0;
  state.motionBaselineSamples = [];
  state.motionBaseline = 0;
  state.locationTrail = [];
  state.lastLocation = null;
  state.lastSpeed = null;
  state.lastAccuracy = null;

  if (state.presenceTimer) {
    clearInterval(state.presenceTimer);
    state.presenceTimer = null;
  }

  motionEl.textContent = '-- m/s²';
  speedEl.textContent = '-- m/s';
  latEl.textContent = '--°';
  lngEl.textContent = '--°';
  accuracyEl.textContent = '-- m';
  setStatus('Tracking stopped');
  startBtn.disabled = false;
  stopBtn.disabled = true;
  emitPresence();
  socket.emit('sensor-stop');
};

startBtn.addEventListener('click', async () => {
  try {
    await start();
  } catch (error) {
    setStatus(error.message);
    startBtn.disabled = false;
    stopBtn.disabled = true;
  }
});

stopBtn.addEventListener('click', stop);

socket.on('connect', () => {
  socket.emit('register', { role: 'phone', label: getClientLabel(), userAgent: navigator.userAgent });
  emitPresence();
  socket.emit('sync-state');
  if (!state.active) setStatus('Connected to server');
});
socket.on('disconnect', () => setStatus('Disconnected'));
