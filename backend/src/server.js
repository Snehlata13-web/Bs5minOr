// Runs the API on your laptop so the web app (and a phone on the same Wi-Fi) can talk to it.
import os from 'node:os';
import { app } from './app.js';
import * as config from './config.js';

const lanIp = () =>
  Object.values(os.networkInterfaces())
    .flat()
    .find((address) => address?.family === 'IPv4' && !address.internal)?.address || 'localhost';

// Express 5 hands listen errors (e.g. port already taken) to this callback instead of throwing.
app.listen(config.PORT, '0.0.0.0', (error) => {
  if (error) {
    const hint = error.code === 'EADDRINUSE'
      ? `Port ${config.PORT} pe pehle se kuch chal raha hai. Band karo: lsof -ti tcp:${config.PORT} | xargs kill`
      : error.message;
    console.error(`❌ Backend start nahi hua: ${hint}`);
    process.exit(1);
  }
  const voice = config.VOICE === 'sarvam'
    ? `sarvam (${Object.entries(config.SARVAM_SPEAKERS).map(([who, speaker]) => `${who}=${speaker}`).join(', ')})`
    : config.VOICE;
  console.log(`Bs5MinuteOr backend (Node) | brain=${config.BRAIN} voice=${voice}`);
  console.log(`Web: http://localhost:${config.PORT}   Phone: http://${lanIp()}:${config.PORT}`);
});
