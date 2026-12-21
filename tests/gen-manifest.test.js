import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { manifest } from '../scripts/gen-manifest.mjs';

const script = fileURLToPath(new URL('../scripts/gen-manifest.mjs', import.meta.url));

const ipkBytes = Buffer.from('fake ipk');
const iconBytes = Buffer.from([1, 2, 3]);
const tag = 'v0.2.0';
const appinfo = { id: 'com.rogger.paperplane', version: '0.2.0', type: 'web', title: 'Paper Plane' };

test('manifest: builds the Homebrew Channel manifest', () => {
  const result = manifest({
    appinfo,
    ipkName: 'com.rogger.paperplane_0.2.0_all.ipk',
    ipkBytes,
    iconBytes,
    description: 'A paper plane game',
    repoUrl: 'https://github.com/RoggerFabri/paper-plane',
    tag,
  });

  assert.equal(
    result.ipkHash.sha256,
    crypto.createHash('sha256').update(ipkBytes).digest('hex'),
  );
  assert.equal(result.ipkSize, 8);
  assert.equal(
    result.ipkUrl,
    'https://github.com/RoggerFabri/paper-plane/releases/download/v0.2.0/com.rogger.paperplane_0.2.0_all.ipk',
  );
  assert.equal(result.iconUri, 'data:image/png;base64,AQID');
  assert.equal(result.rootRequired, false);
  assert.equal(result.sourceUrl, 'https://github.com/RoggerFabri/paper-plane');
  assert.equal(result.appDescription, 'A paper plane game');
  assert.equal(result.id, appinfo.id);
  assert.equal(result.version, appinfo.version);
  assert.equal(result.type, appinfo.type);
  assert.equal(result.title, appinfo.title);
  assert.deepEqual(Object.keys(result), [
    'id',
    'version',
    'type',
    'title',
    'appDescription',
    'iconUri',
    'sourceUrl',
    'rootRequired',
    'ipkUrl',
    'ipkSize',
    'ipkHash',
  ]);
});

test('gen-manifest CLI: tag version mismatch fails mentioning both versions', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paper-plane-manifest-'));
  try {
    fs.mkdirSync(path.join(tmp, 'dist'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'out'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'dist', 'appinfo.json'), JSON.stringify(appinfo));
    fs.writeFileSync(path.join(tmp, 'dist', 'icon.png'), Buffer.from([1, 2, 3]));
    fs.writeFileSync(path.join(tmp, 'out', 'com.rogger.paperplane_0.2.0_all.ipk'), ipkBytes);
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ description: 'A paper plane game' }));

    assert.throws(
      () => execFileSync(process.execPath, [script, 'v9.9.9'], { cwd: tmp, stdio: 'pipe' }),
      (err) => {
        const stderr = String(err.stderr);
        assert.match(stderr, /9\.9\.9/);
        assert.match(stderr, /0\.2\.0/);
        return true;
      },
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
