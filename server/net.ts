import { hostname, networkInterfaces } from 'node:os';

export const plainIp = (ip: string) => ip.replace(/^::ffff:/, '');

/** Every IPv4 address another PC could use, most likely candidates first. */
export function lanAddresses(): { name: string; address: string }[] {
  const found: { name: string; address: string; rank: number }[] = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      let rank = a.address.startsWith('192.168.') ? 0 : a.address.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a.address) ? 2 : 3;
      if (a.address.startsWith('169.254.')) rank = 4; // direct cable without a router
      if (/virtual|vethernet|vmware|vbox|wsl|docker|tailscale|zerotier/i.test(name)) rank += 10;
      found.push({ name, address: a.address, rank });
    }
  }
  return found.sort((a, b) => a.rank - b.rank).map(({ name, address }) => ({ name, address }));
}

export function isHostAddress(ip: string): boolean {
  const address = plainIp(ip);
  if (address === '::1' || address.startsWith('127.')) return true;
  return Object.values(networkInterfaces()).some(list => list?.some(a => a.address === address));
}

/** Accept only requests addressed to an IP, localhost or this machine's name (blocks DNS rebinding). */
export function isTrustedHost(header: string | undefined): boolean {
  if (!header) return false;
  const name = header.replace(/:\d+$/, '').toLowerCase();
  const own = hostname().toLowerCase();
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(name) || name.startsWith('[') || name === 'localhost' || name === own || name === `${own}.local`;
}
