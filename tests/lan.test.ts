import { describe, expect, it } from 'vitest';
import { pickLan } from '../server/lan';
import type { NetworkInterfaceInfo } from 'node:os';
const addr = (address: string, internal = false, family = 'IPv4') => ({ address, internal, family }) as NetworkInterfaceInfo;
describe('LAN selection', () => {
  it('orders physical private ranges and excludes VPN, CGNAT and link local', () => {
    const result = pickLan({ Tailscale: [addr('100.102.1.2')], VPN: [addr('192.168.1.1')], vEthernet: [addr('192.168.1.2')], VirtualBox: [addr('192.168.1.3')], VMware: [addr('192.168.1.4')], WSL: [addr('192.168.1.5')], 'Hyper-V': [addr('192.168.1.6')], Ethernet: [addr('10.1.2.3'), addr('172.16.0.1'), addr('172.31.255.1'), addr('8.8.8.8'), addr('100.64.0.1'), addr('100.127.255.255'), addr('169.254.1.2'), addr('127.0.0.1', true), addr('::1', false, 'IPv6')], WiFi: [addr('192.168.2.3')] });
    expect(result.ip).toBe('192.168.2.3'); expect(result.candidates.map(c => c.ip)).toEqual(['192.168.2.3', '10.1.2.3', '172.16.0.1', '172.31.255.1', '8.8.8.8']);
  });
  it('falls back safely and keeps CGNAT boundary neighbors', () => { expect(pickLan({})).toEqual({ ip: '127.0.0.1', candidates: [] }); expect(pickLan({ Ethernet: [addr('100.63.1.1'), addr('100.128.1.1')] }).candidates).toHaveLength(2); });
});
