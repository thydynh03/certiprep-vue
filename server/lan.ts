import type { NetworkInterfaceInfo } from 'node:os';
export function pickLan(interfaces: Record<string, NetworkInterfaceInfo[] | undefined>) {
  const rank = (ip: string) => ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3;
  const candidates = Object.entries(interfaces).flatMap(([name, entries]) => /tailscale|vpn|vethernet|virtualbox|vmware|wsl|hyper-v/i.test(name) ? [] : (entries ?? []).filter(a => a.family === 'IPv4' && !a.internal && !/^169\.254\./.test(a.address) && !/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a.address)).map(a => ({ name, ip: a.address }))).sort((a, b) => rank(a.ip) - rank(b.ip) || a.name.localeCompare(b.name));
  return { ip: candidates[0]?.ip ?? '127.0.0.1', candidates };
}
