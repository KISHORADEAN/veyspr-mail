import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', root), 'utf8'));

test('manifest is MV3 with a Firefox event page', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.ok(Array.isArray(manifest.background.scripts));
  assert.equal(manifest.background.service_worker, undefined);
  assert.equal(manifest.background.type, 'module');
  assert.ok(existsSync(fileURLToPath(new URL(manifest.background.scripts[0], root))));
});

test('requests only justified permissions', () => {
  const permissions = new Set(manifest.permissions);
  for (const permission of ['storage', 'alarms', 'notifications', 'activeTab', 'scripting']) {
    assert.ok(permissions.has(permission), permission);
  }
  for (const forbidden of ['tabs', 'history', 'cookies', 'webRequest', 'bookmarks', 'downloads']) {
    assert.equal(permissions.has(forbidden), false, forbidden);
  }
  assert.equal(manifest.content_scripts, undefined);
  assert.deepEqual(manifest.optional_host_permissions, ['https://api.mail.tm/*']);
  assert.equal(manifest.host_permissions, undefined);
});

test('popup, options, icons, and background files exist', () => {
  const paths = [
    manifest.action.default_popup,
    manifest.options_ui.page,
    manifest.background.scripts[0],
    ...Object.values(manifest.icons),
  ];
  for (const path of paths) {
    assert.ok(existsSync(fileURLToPath(new URL(path, root))), path);
  }
});

test('declares a Firefox extension id and no data collection', () => {
  assert.equal(manifest.browser_specific_settings.gecko.id, 'veyspr-mail@veyspr.dev');
  assert.deepEqual(
    manifest.browser_specific_settings.gecko.data_collection_permissions.required,
    ['none'],
  );
});
