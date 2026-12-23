// Opens the running app on a real phone over the same Wi-Fi: npm run phone
// Browsers allow the camera, microphone and GPS only over HTTPS, so this puts HTTPS in front of the app.
// The certificate is made fresh each time and never kept, so there is no key to leak.

import { execFileSync } from 'node:child_process';
import { createSocket } from 'node:dgram';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP_PORT = process.env.PORT || 3000;
const PHONE_PORT = process.env.PHONE_PORT || 3443;

// This laptop's address on the Wi-Fi: the one it would use to reach the internet. Nothing is sent.
function wifiAddress() {
  return new Promise((resolve, reject) => {
    const socket = createSocket('udp4');
    socket.on('error', () => reject(Error('This laptop is not connected to a network.')));
    socket.connect(53, '1.1.1.1', () => {
      resolve(socket.address().address);
      socket.close();
    });
  });
}

function makeCertificate(address) {
  const folder = mkdtempSync(join(tmpdir(), 'bin-bole-'));
  const [key, cert] = [join(folder, 'key.pem'), join(folder, 'cert.pem')];
  const options = ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '30', '-subj', '/CN=Bin Bole demo'];
  options.push('-addext', `subjectAltName=IP:${address}`, '-addext', 'extendedKeyUsage=serverAuth');
  options.push('-keyout', key, '-out', cert);
  try {
    // Git for Windows brings openssl, but usually not on the PATH.
    for (const openssl of ['openssl', 'C:/Program Files/Git/usr/bin/openssl.exe']) {
      try {
        execFileSync(openssl, options, { stdio: 'ignore' });
        return { key: readFileSync(key), cert: readFileSync(cert) };
      } catch {
        // try the next one
      }
    }
    throw Error('openssl was not found. Installing Git also installs it.');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function passToApp(req, res) {
  const { url: path, method, headers } = req;
  const onward = request({ host: '127.0.0.1', port: APP_PORT, path, method, headers }, (answer) => {
    res.writeHead(answer.statusCode, answer.headers);
    res.flushHeaders(); // live updates must arrive at once
    answer.pipe(res);
  });
  onward.on('error', () => {
    if (res.headersSent) res.destroy();
    else res.writeHead(502).end('The app is not running. Start it with: npm start');
  });
  res.on('close', () => onward.destroy());
  req.pipe(onward);
}

try {
  const address = await wifiAddress();
  createServer(makeCertificate(address), passToApp)
    .on('error', (e) => console.error(e.code === 'EADDRINUSE' ? 'The phone link is already running.' : e.message))
    .listen(PHONE_PORT, () => {
      console.log(`On a phone on the same Wi-Fi, open: https://${address}:${PHONE_PORT}/user.html`);
      console.log('The phone warns that the connection is not private, because this laptop made the certificate.');
      console.log('For this address only, that is expected: show details, then visit the website.');
    });
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
