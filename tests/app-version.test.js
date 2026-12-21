import test from 'node:test';
import assert from 'node:assert/strict';
import { appVersion } from '../scripts/app-version.mjs';

test('appVersion: missing value yields null', () => {
  assert.equal(appVersion(undefined), null);
  assert.equal(appVersion(''), null);
});

test('appVersion: valid X.Y.Z passes through', () => {
  assert.equal(appVersion('0.2.0'), '0.2.0');
  assert.equal(appVersion('10.20.30'), '10.20.30');
});

test('appVersion: malformed values throw naming X.Y.Z', () => {
  for (const x of ['v0.2.0', '1.2', '1.2.3-beta', '1.2.3.4', ' 1.2.3']) {
    assert.throws(() => appVersion(x), /X\.Y\.Z/);
  }
});
