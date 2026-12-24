// This laptop's address on the Wi-Fi, for a phone in the same room (npm run phone, and the code on /launch.html).
import { createSocket } from 'node:dgram';
import { connect } from 'node:net';

export const PHONE_PORT = process.env.PHONE_PORT || 3443;

// The address it would use to reach the internet. Nothing is sent.
export function wifiAddress() {
  return new Promise((resolve, reject) => {
    const socket = createSocket('udp4');
    socket.on('error', () => reject(Error('This laptop is not connected to a network.')));
    socket.connect(53, '1.1.1.1', () => {
      resolve(socket.address().address);
      socket.close();
    });
  });
}

// Where phones reach this laptop, or null while `npm run phone` is not running.
export async function phoneLink() {
  const open = await new Promise((resolve) => {
    const probe = connect(PHONE_PORT, '127.0.0.1');
    const done = (answer) => (probe.destroy(), resolve(answer));
    probe.setTimeout(500, () => done(false));
    probe.on('connect', () => done(true)).on('error', () => done(false));
  });
  if (!open) return null;
  return wifiAddress().then(
    (address) => `https://${address}:${PHONE_PORT}`,
    () => null,
  );
}
