import { execFileSync } from 'node:child_process';
import { mkdir, writeFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isIP } from 'node:net';
import { randomBytes, randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

// Haricî komut shell üzerinden çalıştırılmaz. IP ayrıca doğrulanır.
export async function setupLocal({ directory, ip = '127.0.0.1', openssl = 'openssl' }) {
  if (isIP(ip) !== 4) throw new Error('Geçerli IPv4 adresi gerekli.');
  const dir = resolve(directory);
  try { await access(dir); throw new Error('Hedef zaten var; mevcut CA/tokenlar üzerine yazılmaz.'); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const run = args => execFileSync(openssl, args, { cwd: dir, stdio: 'pipe', windowsHide: true });
  const write = (name, text) => writeFile(resolve(dir, name), text, { mode: 0o600 });
  await write('root.cnf', '[req]\ndistinguished_name=dn\nx509_extensions=v3_ca\n[dn]\n[v3_ca]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n');
  await write('server.cnf', '[req]\ndistinguished_name=dn\n[dn]\n');
  await write('server.ext', 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=IP:127.0.0.1'+(ip === '127.0.0.1' ? '' : `,IP:${ip}`)+'\n');
  run(['genpkey', '-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048', '-out', 'rootCA.key']);
  run(['req', '-x509', '-new', '-key', 'rootCA.key', '-sha256', '-days', '365', '-subj', '/CN=LocalDrop Test Root CA', '-config', 'root.cnf', '-out', 'rootCA.pem']);
  run(['genpkey', '-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048', '-out', 'server.key']);
  run(['req', '-new', '-key', 'server.key', '-subj', '/CN=LocalDrop S', '-config', 'server.cnf', '-out', 'server.csr']);
  run(['x509', '-req', '-in', 'server.csr', '-CA', 'rootCA.pem', '-CAkey', 'rootCA.key', '-CAcreateserial', '-out', 'server.pem', '-days', '90', '-sha256', '-extfile', 'server.ext']);
  const devices = ['Demo A', 'Demo B', 'Demo C'].map(displayName => ({ displayName, deviceId: randomUUID(), deviceToken: randomBytes(32).toString('hex') }));
  const config = {
    serverId: randomUUID(), host: '127.0.0.1', port: 8443,
    tls: { key: 'server.key', cert: 'server.pem' }, devices,
  };
  await write('server.local.json', JSON.stringify(config, null, 2)+'\n');
  return config;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: {
      ip: { type: 'string', default: '127.0.0.1' }, out: { type: 'string', default: 'local' },
      openssl: { type: 'string', default: 'openssl' },
    } });
    await setupLocal({ directory: values.out, ip: values.ip, openssl: values.openssl });
    console.log('Yerel CA, sunucu sertifikası ve rastgele test kimlikleri hazır. Tokenlar ekrana yazılmadı.');
    console.log(`Yapılandırma: ${resolve(values.out, 'server.local.json')}`);
    console.log('Sunucu varsayılan olarak yalnızca 127.0.0.1 üzerinde dinler. LAN adımları README içinde.');
  } catch (e) { console.error(`Kurulum başarısız: ${e.code ?? e.message}. README OpenSSL adımlarını kontrol edin.`); process.exitCode = 1; }
}
