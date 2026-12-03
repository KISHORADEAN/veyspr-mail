import { createStorageManager } from '../storage/storage-manager.js';
import { createProvider, listProviders } from '../providers/provider-registry.js';
import { removeAddress } from '../addresses/address-manager.js';
import { toUserMessage } from '../providers/errors.js';

const browser = globalThis.browser;
const store = createStorageManager(browser.storage.local);
const $ = (id) => document.getElementById(id);

const state = {
  settings: null,
  addresses: [],
  activeAddressId: null,
  providers: [],
};

const els = {
  status: $('status'),
  versionBadge: $('versionBadge'),
  theme: $('theme'),
  autoRefresh: $('autoRefresh'),
  refreshMinutes: $('refreshMinutes'),
  notifications: $('notifications'),
  addressList: $('addressList'),
  noAddresses: $('noAddresses'),
  passwordLength: $('passwordLength'),
  pwLower: $('pwLower'),
  pwUpper: $('pwUpper'),
  pwDigits: $('pwDigits'),
  pwSymbols: $('pwSymbols'),
  clearCache: $('clearCache'),
  clearData: $('clearData'),
  providerRows: $('providerRows'),
  attribution: $('attribution'),
};

let statusTimer = null;

function setStatus(message, kind = 'ok') {
  clearTimeout(statusTimer);
  els.status.hidden = !message;
  els.status.textContent = message || '';
  els.status.classList.toggle('is-error', kind === 'error');
  if (message) {
    statusTimer = setTimeout(() => {
      els.status.hidden = true;
    }, 6000);
  }
}

function applyTheme() {
  if (state.settings.theme === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = state.settings.theme;
}

function providerName(providerId) {
  return state.providers.find((provider) => provider.id === providerId)?.name || providerId;
}

async function saveSettings(patch, message = 'Settings saved') {
  try {
    state.settings = await store.saveSettings(patch);
    applyTheme();
    setStatus(message);
  } catch {
    setStatus('Could not save settings.', 'error');
  }
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'unknown date' : date.toLocaleDateString();
}

function renderAddresses() {
  els.addressList.replaceChildren();
  els.noAddresses.hidden = state.addresses.length > 0;

  for (const address of state.addresses) {
    const item = document.createElement('li');
    item.className = 'address-item';

    const main = document.createElement('div');
    main.className = 'address-main';
    const email = document.createElement('div');
    email.className = 'address-email';
    email.textContent = address.address;
    const meta = document.createElement('div');
    meta.className = 'meta muted small';
    meta.textContent = `${providerName(address.providerId)} · added ${formatDate(address.createdAt)}`;
    main.append(email, meta);

    if (address.id === state.activeAddressId) {
      const pill = document.createElement('span');
      pill.className = 'pill active';
      pill.textContent = 'active';
      main.append(pill);
    }

    const actions = document.createElement('div');
    actions.className = 'address-actions';

    if (address.id !== state.activeAddressId) {
      const use = document.createElement('button');
      use.type = 'button';
      use.className = 'button';
      use.textContent = 'Use';
      use.addEventListener('click', () => switchAddress(address.id));
      actions.append(use);
    }

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'button';
    remove.textContent = 'Remove locally';
    remove.addEventListener('click', () => removeLocal(address));
    actions.append(remove);

    const definition = state.providers.find((provider) => provider.id === address.providerId);
    if (definition?.capabilities.deleteAddress) {
      const removeRemote = document.createElement('button');
      removeRemote.type = 'button';
      removeRemote.className = 'button button-danger';
      removeRemote.textContent = 'Delete at provider';
      removeRemote.addEventListener('click', () => deleteRemote(address));
      actions.append(removeRemote);
    }

    item.append(main, actions);
    els.addressList.append(item);
  }
}

async function switchAddress(addressId) {
  state.activeAddressId = addressId;
  await store.setActiveAddressId(addressId);
  renderAddresses();
  setStatus('Active address changed.');
}

async function dropLocal(address) {
  state.addresses = removeAddress(state.addresses, address.id);
  await store.saveAddresses(state.addresses);
  await store.removeCacheEntry(address.id);
  if (state.activeAddressId === address.id) {
    state.activeAddressId = state.addresses[0]?.id || null;
    await store.setActiveAddressId(state.activeAddressId);
  }
  renderAddresses();
}

async function removeLocal(address) {
  const confirmed = window.confirm(
    `Remove ${address.address} from Veyspr Mail?\n\nThis only removes the local entry. The account and its messages may still exist at ${providerName(address.providerId)}.`,
  );
  if (!confirmed) return;
  await dropLocal(address);
  setStatus('Address removed from this browser. It was not deleted at the provider.');
}

async function ensureProviderPermission(providerId) {
  const definition = state.providers.find((provider) => provider.id === providerId);
  if (!definition) return false;
  const origin = `${new URL(definition.baseUrl).origin}/*`;
  // Request immediately from the click handler; awaiting contains() first
  // consumes Firefox's transient user gesture and suppresses the permission prompt.
  return browser.permissions.request({ origins: [origin] });
}

async function deleteRemote(address) {
  const name = providerName(address.providerId);
  const confirmed = window.confirm(
    `Permanently delete ${address.address} at ${name}?\n\nThis deletes the account and its messages at the provider. It cannot be undone. Veyspr Mail will also remove the local entry.`,
  );
  if (!confirmed) return;

  try {
    if (!(await ensureProviderPermission(address.providerId))) {
      setStatus('Provider access was not granted, so nothing was deleted.', 'error');
      return;
    }
    const provider = createProvider(address.providerId);
    await provider.deleteAddress(address);
    await dropLocal(address);
    setStatus('Address and its messages were deleted at the provider.');
  } catch (error) {
    setStatus(toUserMessage(error), 'error');
  }
}

function renderProviders() {
  els.providerRows.replaceChildren();
  for (const provider of state.providers) {
    const row = document.createElement('tr');
    const readonly = (value) => {
      const cell = document.createElement('td');
      cell.textContent = value ? 'Yes' : 'No';
      cell.className = value ? 'yes' : 'no';
      return cell;
    };

    const name = document.createElement('td');
    name.textContent = provider.name;
    const status = document.createElement('td');
    status.textContent = `${provider.status} ${provider.verifiedAt}`;

    row.append(
      name,
      status,
      readonly(provider.capabilities.createAddress),
      readonly(provider.capabilities.listMessages),
      readonly(provider.capabilities.getMessage),
      readonly(provider.capabilities.deleteAddress),
    );

    const rate = document.createElement('td');
    rate.textContent = provider.rateLimit;
    row.append(rate);
    els.providerRows.append(row);
  }

  const definition = state.providers[0];
  if (definition) {
    els.attribution.replaceChildren();
    const link = document.createElement('a');
    link.href = definition.homepage;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = definition.attribution;
    els.attribution.append(link, document.createTextNode(` · API docs: ${definition.docsUrl}`));
  }
}

function bindSettings() {
  els.theme.addEventListener('change', () => saveSettings({ theme: els.theme.value }));

  els.autoRefresh.addEventListener('change', () =>
    saveSettings({ autoRefresh: els.autoRefresh.checked }),
  );

  els.refreshMinutes.addEventListener('change', () =>
    saveSettings({ refreshMinutes: Number(els.refreshMinutes.value) }),
  );

  els.notifications.addEventListener('change', () =>
    saveSettings({ notifications: els.notifications.checked }),
  );

  const savePasswordDefaults = () => {
    const length = Math.min(64, Math.max(8, Number(els.passwordLength.value) || 20));
    els.passwordLength.value = String(length);
    saveSettings({
      password: {
        length,
        lowercase: els.pwLower.checked,
        uppercase: els.pwUpper.checked,
        digits: els.pwDigits.checked,
        symbols: els.pwSymbols.checked,
      },
    });
  };
  for (const input of [els.passwordLength, els.pwLower, els.pwUpper, els.pwDigits, els.pwSymbols]) {
    input.addEventListener('change', savePasswordDefaults);
  }
}

function bindDataActions() {
  els.clearCache.addEventListener('click', async () => {
    await store.clearCache();
    setStatus('Cached message summaries cleared.');
  });

  els.clearData.addEventListener('click', async () => {
    const confirmed = window.confirm(
      'Remove all Veyspr Mail local data?\n\nThis deletes saved addresses, provider credentials, cached summaries, and settings from this browser. It does not delete any account or message at the provider.',
    );
    if (!confirmed) return;
    await store.clearLocalData();
    const snapshot = await store.getSnapshot();
    state.settings = snapshot.settings;
    state.addresses = [];
    state.activeAddressId = null;
    applyTheme();
    els.theme.value = state.settings.theme;
    els.autoRefresh.checked = state.settings.autoRefresh;
    els.notifications.checked = state.settings.notifications;
    els.refreshMinutes.value = String(state.settings.refreshMinutes);
    els.passwordLength.value = String(state.settings.password.length);
    els.pwLower.checked = state.settings.password.lowercase;
    els.pwUpper.checked = state.settings.password.uppercase;
    els.pwDigits.checked = state.settings.password.digits;
    els.pwSymbols.checked = state.settings.password.symbols;
    renderAddresses();
    setStatus('All local Veyspr Mail data was removed.');
  });
}

async function init() {
  state.providers = listProviders();
  els.versionBadge.textContent = `v${browser.runtime.getManifest().version}`;

  const snapshot = await store.getSnapshot();
  state.settings = snapshot.settings;
  state.addresses = snapshot.addresses;
  state.activeAddressId = snapshot.activeAddressId;
  await store.pruneCache();
  await store.pruneLedger();

  applyTheme();
  els.theme.value = state.settings.theme;
  els.autoRefresh.checked = state.settings.autoRefresh;
  els.refreshMinutes.value = String(state.settings.refreshMinutes);
  els.notifications.checked = state.settings.notifications;
  els.passwordLength.value = String(state.settings.password.length);
  els.pwLower.checked = state.settings.password.lowercase;
  els.pwUpper.checked = state.settings.password.uppercase;
  els.pwDigits.checked = state.settings.password.digits;
  els.pwSymbols.checked = state.settings.password.symbols;

  bindSettings();
  bindDataActions();
  renderAddresses();
  renderProviders();
}

init().catch(() => setStatus('Could not load settings.', 'error'));
