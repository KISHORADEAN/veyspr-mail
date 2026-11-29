import { createStorageManager } from '../storage/storage-manager.js';
import { createProvider, getProviderDefinition } from '../providers/provider-registry.js';
import { createPoller } from '../inbox/poller.js';
import { pruneLedger } from '../inbox/notification-ledger.js';
import { STORAGE_KEYS } from '../storage/defaults.js';

const ALARM_NAME = 'veyspr-poll';
const store = createStorageManager(browser.storage.local);

function providerOrigin(providerId) {
  const definition = getProviderDefinition(providerId);
  return definition ? `${new URL(definition.baseUrl).origin}/*` : null;
}

async function hasHostPermission(providerId) {
  const origin = providerOrigin(providerId);
  if (!origin) return false;
  return browser.permissions.contains({ origins: [origin] });
}

async function syncAlarm() {
  const settings = await store.getSettings();
  if (settings.autoRefresh) {
    const minutes = Math.max(1, Number(settings.refreshMinutes) || 5);
    await browser.alarms.create(ALARM_NAME, { periodInMinutes: minutes, delayInMinutes: minutes });
  } else {
    await browser.alarms.clear(ALARM_NAME);
  }
}

async function pollInboxes() {
  const [settings, addresses, storedLedger] = await Promise.all([
    store.getSettings(),
    store.getAddresses(),
    store.getLedger(),
  ]);

  // Background polling exists to notify. Without notifications, only the open
  // popup refreshes, which avoids pointless provider requests.
  if (!settings.autoRefresh || !settings.notifications || addresses.length === 0) return;
  if (!(await hasHostPermission('mailtm'))) return;

  const ledger = pruneLedger(storedLedger);
  const seen = new Set(Object.keys(ledger));
  const providers = new Map();

  const poller = createPoller({
    getAddresses: async () => addresses,
    createProvider: (providerId) => {
      if (!providers.has(providerId)) providers.set(providerId, createProvider(providerId));
      return providers.get(providerId);
    },
    seen,
    onNewMessages: async (address, messages) => {
      for (const message of messages.slice(0, 3)) {
        await browser.notifications.create(`veyspr:${address.id}:${message.id}`, {
          type: 'basic',
          iconUrl: browser.runtime.getURL('icons/icon-96.png'),
          title: 'Veyspr Mail · New message',
          message: 'Open Veyspr Mail to read it. Message contents are not shown in notifications.',
        });
      }
    },
    persistSeen: async (keys) => {
      const next = { ...ledger };
      const timestamp = Date.now();
      for (const key of keys) next[key] = timestamp;
      await store.saveLedger(next);
    },
    onError: (error, address) => {
      console.warn('Veyspr Mail poll failed', address.id, error?.code || 'unknown');
    },
  });

  await poller.poll();
  await store.pruneLedger();
  await store.pruneCache();
}

browser.runtime.onInstalled.addListener(() => {
  syncAlarm().catch((error) => console.warn('Veyspr Mail alarm setup failed', error?.name));
});

browser.runtime.onStartup.addListener(() => {
  syncAlarm().catch((error) => console.warn('Veyspr Mail alarm setup failed', error?.name));
});

browser.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  if (Object.prototype.hasOwnProperty.call(changes, STORAGE_KEYS.settings)) {
    syncAlarm().catch((error) => console.warn('Veyspr Mail alarm setup failed', error?.name));
  }
});

browser.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  pollInboxes().catch((error) => console.warn('Veyspr Mail poll failed', error?.code || 'unknown'));
});

// Ensure the alarm reflects stored settings after the event page wakes up.
syncAlarm().catch(() => {});
