# NEXORA Studio

## Windows Desktop
NEXORA Desktop opens the existing NEXORA workspace in a hardened Electron window and runs Node.js projects locally using the Node.js and npm runtimes bundled with the installer.

- Run project: `node index.js`, or `npm run start` when package.json defines a start script.
- Terminal commands supported: `node`, `npm`, and `npx`.
- Project files are copied into the app's local workspace before running.
- The computer must remain on and connected to the internet while a bot is running.
- Closing NEXORA stops the process.
- Mobile NEXORA remains an editor/controller only; iOS does not run persistent Node.js processes.

Build locally: `npm install`, `npm run build`, `npm run desktop:build`.
