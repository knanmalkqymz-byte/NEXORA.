# NEXORA Studio

## Windows Desktop
NEXORA Desktop wraps the NEXORA workspace in a hardened Electron window and adds a local Node.js runner. Install Node.js LTS on Windows first, then install NEXORA. The app uses the existing NEXORA account and cloud workspace.

- Run project: runs `node index.js`, or `npm run start` when package.json defines a start script.
- Terminal commands currently supported: `node`, `npm`, and `npx`.
- The computer must remain on and connected to the internet while a bot is running.
- The app stops child processes when the desktop app closes.
- Mobile NEXORA remains an editor/controller only; it does not run persistent Node.js processes on iOS.

Build locally: `npm install`, `npm run build`, `npm run desktop:build`.
