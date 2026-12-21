// Generates the Homebrew Channel manifest for a release: out/<appinfo.id>.manifest.json.
// CLI usage: node scripts/gen-manifest.mjs vX.Y.Z
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

const REPO_URL = 'https://github.com/RoggerFabri/paper-plane';

export function manifest({ appinfo, ipkName, ipkBytes, iconBytes, description, repoUrl, tag }) {
  return {
    id: appinfo.id,
    version: appinfo.version,
    type: appinfo.type,
    title: appinfo.title,
    appDescription: description,
    iconUri: `data:image/png;base64,${iconBytes.toString('base64')}`,
    sourceUrl: repoUrl,
    rootRequired: false,
    ipkUrl: `${repoUrl}/releases/download/${tag}/${ipkName}`,
    ipkSize: ipkBytes.length,
    ipkHash: { sha256: crypto.createHash('sha256').update(ipkBytes).digest('hex') },
  };
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

function main() {
  const tag = process.argv[2];
  if (!tag) {
    fail('usage: node scripts/gen-manifest.mjs <tag> (e.g. v0.2.0)');
    return;
  }

  if (!fs.existsSync('out')) {
    fail('no .ipk found in out/; run npm run package first');
    return;
  }
  const ipks = fs
    .readdirSync('out')
    .filter((name) => name.endsWith('.ipk'))
    .map((name) => path.join('out', name));
  if (ipks.length === 0) {
    fail(`no .ipk found in out/; run npm run package first`);
    return;
  }
  if (ipks.length > 1) {
    fail(`expected exactly one .ipk in out/, found ${ipks.length}: ${ipks.join(', ')}`);
    return;
  }
  const ipkPath = ipks[0];

  const appinfo = JSON.parse(fs.readFileSync(path.join('dist', 'appinfo.json'), 'utf8'));
  const version = tag.startsWith('v') ? tag.slice(1) : tag;
  if (version !== appinfo.version) {
    fail(`tag ${tag} (version ${version}) does not match appinfo version ${appinfo.version}`);
    return;
  }

  const packageJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
  const result = manifest({
    appinfo,
    ipkName: path.basename(ipkPath),
    ipkBytes: fs.readFileSync(ipkPath),
    iconBytes: fs.readFileSync(path.join('dist', 'icon.png')),
    description: packageJson.description,
    repoUrl: REPO_URL,
    tag,
  });

  const outPath = path.join('out', `${appinfo.id}.manifest.json`);
  fs.writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`);
  process.stdout.write(`${outPath}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
