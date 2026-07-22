# IOT Phone Sensor Dashboard

Minimal IoT demo that streams phone motion and GPS data to a live dashboard and raises a crash-style alert when a strong motion spike appears with movement.

## What it does

- `index.html` turns a phone into the sensor source.
- `dashboard.html` shows the live feed.
- `src/server.js` relays data with Socket.IO and keeps the latest state.

## Run it

```bash
npm install
npm start
```

Open:

- `http://localhost:3000/` on the computer running the server
- `http://YOUR_COMPUTER_IP:3000/` on your Android phone
- `http://YOUR_COMPUTER_IP:3000/dashboard.html` on your dashboard device or another tab

## Android setup

1. Put your Android phone and the computer on the same Wi-Fi network.
2. Open Chrome on the phone.
3. Visit `http://YOUR_COMPUTER_IP:3000/` and tap `Start tracking`.
4. Allow Location when Android asks for it.
5. Use `Stop tracking` when you want to pause the sensor feed.
6. Keep the screen awake while testing so motion events keep flowing.
7. Open `http://YOUR_COMPUTER_IP:3000/dashboard.html` on another device or browser tab to watch the live data.

If you do not know your computer IP, run `ip addr` or `hostname -I` in the terminal and use the local network address shown there.

## Notes

- Android motion tracking works in Chrome without a special permission popup.
- GPS and motion work on localhost and on your local network IP over HTTP for this demo.
- If no sensor data is available, the dashboard still runs and waits for a phone connection.