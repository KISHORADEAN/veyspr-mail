import { createStorageManager } from '../storage/storage-manager.js';
import { addAddress, canAddAddress, MAX_ADDRESSES } from '../addresses/address-manager.js';
import { createProvider, getProviderDefinition, listProviders } from '../providers/provider-registry.js';
import { toUserMessage } from '../providers/errors.js';
import { detectCodes } from '../inbox/otp-detector.js';
import { extractLinks } from '../inbox/link-detector.js';
import { searchMessages } from '../inbox/message-parser.js';
import { generatePassword } from '../security/password-generator.js';
import { parseHttpUrl } from '../security/url-validation.js';
import { fillRegistrationEmail } from '../content/registration-assistant.js';

const browser = globalThis.browser;
const store = createStorageManager(browser.storage.local);
const $ = (id) => document.getElementById(id);

const state = {
  settings: null,
  addresses: [],
  activeAddressId: null,
  cache: {},
  messages: [],
  providers: [],
  query: '',
  view: 'inbox',
  passwordValue: '',
  detailText: '',
};

const els = {
  themeToggle: $('themeToggle'),
  openOptions: $('openOptions'),
  permissionBanner: $('permissionBanner'),
  grantPermission: $('grantPermission'),
  providerBadge: $('providerBadge'),
  addressCount: $('addressCount'),
  fillPage: $('fillPage'),
  copyAddress: $('copyAddress'),
  addressText: $('addressText'),
  addressSelect: $('addressSelect'),
  newAddress: $('newAddress'),
  addressHint: $('addressHint'),
  tabs: [...document.querySelectorAll('.tab')],
  statusBanner: $('statusBanner'),
  statusText: $('statusText'),
  dismissStatus: $('dismissStatus'),
  inboxView: $('inboxView'),
  passwordView: $('passwordView'),
  detailView: $('detailView'),
  search: $('search'),
  refresh: $('refresh'),
  inboxStatus: $('inboxStatus'),
  messageList: $('messageList'),
  emptyInbox: $('emptyInbox'),
  noAddress: $('noAddress'),
  generateEmpty: $('generateEmpty'),
  passwordOutput: $('passwordOutput'),
  generatePassword: $('generatePassword'),
  copyPassword: $('copyPassword'),
  passwordLength: $('passwordLength'),
  passwordLengthValue: $('passwordLengthValue'),
  pwLower: $('pwLower'),
  pwUpper: $('pwUpper'),
  pwDigits: $('pwDigits'),
  pwSymbols: $('pwSymbols'),
  backToInbox: $('backToInbox'),
  detailSubject: $('detailSubject'),
  detailFrom: $('detailFrom'),
  detailDate: $('detailDate'),
  copyMessage: $('copyMessage'),
  otpSection: $('otpSection'),
  otpList: $('otpList'),
  linkSection: $('linkSection'),
  linkList: $('linkList'),
  detailBody: $('detailBody'),
  providerLink: $('providerLink'),
  toast: $('toast'),
};

let refreshPromise = null;
let addressCreationInFlight = false;
let refreshTimer = null;
let toastTimer = null;

function providerDefinition(providerId) {
  return getProviderDefinition(providerId);
}

function providerName(providerId) {
  return providerDefinition(providerId)?.name || providerId || 'provider';
}

function activeAddress() {
  return state.addresses.find((address) => address.id === state.activeAddressId) || null;
}

function applyTheme() {
  const theme = state.settings.theme;
  if (theme === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = theme;
  els.themeToggle.textContent = theme === 'dark' ? '☾' : theme === 'light' ? '☀' : '◐';
  els.themeToggle.title = `Theme: ${theme}`;
}

function setStatus(message, kind = 'error') {
  els.statusBanner.hidden = !message;
  els.statusBanner.classList.toggle('banner-error', kind === 'error');
  els.statusBanner.classList.toggle('banner-warn', kind === 'warn');
  els.statusText.textContent = message || '';
}

function toast(message) {
  clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.hidden = false;
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2200);
}

async function copyText(text, label = 'Copied') {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    toast(`${label} copied`);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    toast(ok ? `${label} copied` : 'Copy failed');
  }
}

function formatClock(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatRelative(value) {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return 'unknown';
  const diff = Date.now() - time;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return new Date(time).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function applyPasswordSettings() {
  const prefs = state.settings.password;
  els.passwordLength.value = String(prefs.length);
  els.passwordLengthValue.textContent = String(prefs.length);
  els.pwLower.checked = prefs.lowercase;
  els.pwUpper.checked = prefs.uppercase;
  els.pwDigits.checked = prefs.digits;
  els.pwSymbols.checked = prefs.symbols;
}

function renderAddressPanel() {
  const address = activeAddress();
  const definition = providerDefinition(address?.providerId);
  const count = state.addresses.length;

  els.providerBadge.textContent = definition?.name || (address ? providerName(address.providerId) : state.providers[0]?.name) || 'provider';
  els.addressCount.textContent = `${count} / ${MAX_ADDRESSES}`;
  els.addressText.textContent = address?.address || 'No address yet';
  els.copyAddress.disabled = !address;
  els.fillPage.hidden = !address;
  els.newAddress.disabled = !canAddAddress(state.addresses);
  els.newAddress.title = els.newAddress.disabled
    ? `Veyspr Mail allows at most ${MAX_ADDRESSES} saved addresses.`
    : 'Create a new temporary address';

  els.addressSelect.replaceChildren();
  if (state.addresses.length === 0) {
    const option = document.createElement('option');
    option.textContent = 'No saved addresses';
    option.value = '';
    els.addressSelect.append(option);
    els.addressSelect.disabled = true;
  } else {
    els.addressSelect.disabled = false;
    for (const item of state.addresses) {
      const option = document.createElement('option');
      option.value = item.id;
      option.textContent = `${item.address} · ${providerName(item.providerId)}`;
      els.addressSelect.append(option);
    }
    els.addressSelect.value = state.activeAddressId || '';
  }

  els.addressHint.textContent = address
    ? 'Saved locally. Removing it does not delete it at the provider.'
    : 'Provider access is requested only when you need it.';
}

function unreadCount() {
  return state.messages.filter((message) => !message.seen).length;
}

function renderInbox() {
  const address = activeAddress();
  const entry = address ? state.cache[address.id] : null;
  state.messages = Array.isArray(entry?.messages) ? entry.messages : [];

  const visible = searchMessages(state.messages, state.query, {
    address: address?.address,
    providerName: providerName(address?.providerId),
  });

  els.messageList.replaceChildren();
  els.noAddress.hidden = Boolean(address);
  els.emptyInbox.hidden = !(address && state.messages.length === 0);
  els.search.disabled = !address;
  els.refresh.disabled = !address;

  if (!address) {
    els.inboxStatus.textContent = '';
    return;
  }

  if (state.messages.length === 0) {
    els.inboxStatus.textContent = entry ? `Updated ${formatRelative(entry.fetchedAt)}` : 'Not loaded yet';
  } else if (visible.length === 0) {
    els.inboxStatus.textContent = 'No messages match your search.';
  } else {
    const unread = unreadCount();
    els.inboxStatus.textContent = `${visible.length} shown${unread > 0 ? ` · ${unread} unread` : ''} · updated ${formatRelative(entry?.fetchedAt)}`;
  }

  const fragment = document.createDocumentFragment();
  for (const message of visible) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'message-item';
    button.dataset.messageId = message.id;

    const row = document.createElement('span');
    row.className = 'message-row';
    if (!message.seen) {
      const dot = document.createElement('span');
      dot.className = 'unread-dot';
      dot.setAttribute('aria-label', 'Unread');
      row.append(dot);
    }
    const sender = document.createElement('span');
    sender.className = 'message-sender';
    sender.textContent = message.from?.name || message.from?.address || 'Unknown sender';
    const time = document.createElement('span');
    time.className = 'message-time';
    time.textContent = formatClock(message.createdAt);
    row.append(sender, time);

    const subject = document.createElement('span');
    subject.className = 'message-subject';
    subject.textContent = message.subject;

    button.append(row, subject);
    if (message.intro) {
      const intro = document.createElement('span');
      intro.className = 'message-intro';
      intro.textContent = message.intro;
      button.append(intro);
    }
    item.append(button);
    fragment.append(item);
  }
  els.messageList.append(fragment);
}

async function ensurePermission(providerId, interactive = false) {
  const definition = providerDefinition(providerId);
  if (!definition) return false;
  const origin = `${new URL(definition.baseUrl).origin}/*`;

  if (!interactive) {
    try {
      return await browser.permissions.contains({ origins: [origin] });
    } catch {
      return false;
    }
  }

  // Call request() first: Firefox only shows the prompt while the click still
  // counts as a user gesture, and an await before it can consume that gesture.
  try {
    const granted = await browser.permissions.request({ origins: [origin] });
    if (granted) els.permissionBanner.hidden = true;
    return granted;
  } catch {
    return false;
  }
}

async function updatePermissionBanner() {
  const definition = state.providers[0];
  if (!definition) {
    els.permissionBanner.hidden = true;
    return;
  }
  const granted = await ensurePermission(definition.id, false);
  els.permissionBanner.hidden = granted;
}

async function handleGenerate() {
  if (addressCreationInFlight) return;
  addressCreationInFlight = true;
  els.newAddress.disabled = true;
  els.generateEmpty.disabled = true;
  els.newAddress.textContent = 'Working…';

  try {
    const definition = state.providers[0];
    if (!definition) return;
    if (!canAddAddress(state.addresses)) {
      setStatus(`Veyspr Mail keeps at most ${MAX_ADDRESSES} addresses. Remove one in Settings first.`, 'warn');
      return;
    }
    setStatus('');

    if (!(await ensurePermission(definition.id, true))) {
      setStatus('Provider access was not granted, so no address was created.');
      return;
    }

    const provider = createProvider(definition.id);
    const created = await provider.createAddress();
    const next = addAddress(state.addresses, created);
    const added = next[next.length - 1];
    await store.saveAddresses(next);
    state.addresses = next;
    state.activeAddressId = added.id;
    await store.setActiveAddressId(added.id);
    renderAddressPanel();
    renderInbox();
    toast('Address created');
    refresh({ manual: false });
  } catch (error) {
    setStatus(toUserMessage(error));
  } finally {
    addressCreationInFlight = false;
    els.newAddress.textContent = 'Generate';
    els.generateEmpty.disabled = !canAddAddress(state.addresses);
    renderAddressPanel();
  }
}

function refresh({ manual = true } = {}) {
  if (refreshPromise) return refreshPromise;
  const address = activeAddress();
  if (!address) {
    renderInbox();
    return Promise.resolve();
  }

  refreshPromise = (async () => {
    els.refresh.classList.add('is-busy');
    els.refresh.disabled = true;
    try {
      if (!(await ensurePermission(address.providerId, manual))) {
        if (manual) setStatus('Grant provider access to refresh this inbox.');
        return;
      }
      const provider = createProvider(address.providerId);
      const messages = await provider.listMessages(address);
      const entry = await store.saveCacheEntry(address.id, messages);
      state.cache[address.id] = entry;
      if (state.activeAddressId === address.id) {
        renderInbox();
        if (manual) toast(messages.length === 0 ? 'Inbox is empty' : `${messages.length} message${messages.length === 1 ? '' : 's'}`);
      }
      setStatus('');
    } catch (error) {
      setStatus(toUserMessage(error));
    } finally {
      els.refresh.classList.remove('is-busy');
      els.refresh.disabled = false;
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

function showView(view) {
  state.view = view;
  els.inboxView.hidden = view !== 'inbox';
  els.passwordView.hidden = view !== 'passwords';
  els.detailView.hidden = true;
  for (const tab of els.tabs) {
    const active = tab.dataset.view === view;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  }
  if (view === 'passwords' && !state.passwordValue) generateLocalPassword();
}

function showDetail() {
  els.inboxView.hidden = true;
  els.passwordView.hidden = true;
  els.detailView.hidden = false;
}

function renderDetail(message) {
  els.detailSubject.textContent = message.subject;
  els.detailFrom.textContent = message.from?.address
    ? `${message.from.name ? `${message.from.name} · ` : ''}${message.from.address}`
    : 'Unknown sender';
  els.detailDate.textContent = message.createdAt
    ? new Date(message.createdAt).toLocaleString()
    : '';
  els.detailBody.textContent = message.text || '(No readable text could be extracted from this message.)';
  state.detailText = message.text || '';

  const codes = detectCodes({ subject: message.subject, text: message.text });
  els.otpSection.hidden = codes.length === 0;
  els.otpList.replaceChildren();
  for (const candidate of codes) {
    const chip = document.createElement('span');
    chip.className = 'chip';
    const code = document.createElement('code');
    code.textContent = candidate.code;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Copy';
    button.title = `Copy code (${candidate.confidence} confidence)`;
    button.addEventListener('click', () => copyText(candidate.code, 'Code'));
    chip.append(code, button);
    els.otpList.append(chip);
  }

  const links = extractLinks(message.text);
  els.linkSection.hidden = links.length === 0;
  els.linkList.replaceChildren();
  for (const link of links) {
    const item = document.createElement('li');
    item.className = 'link-item';

    const row = document.createElement('div');
    row.className = 'link-row';
    const host = document.createElement('span');
    host.className = 'link-host';
    host.textContent = link.hostname;
    host.title = link.url;
    row.append(host);

    if (link.likelyVerification) {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = 'verify';
      row.append(tag);
    }

    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'button link-open';
    open.textContent = 'Open';
    open.dataset.url = link.url;
    row.append(open);
    item.append(row);

    if (link.flags.length > 0) {
      const flags = document.createElement('p');
      flags.className = 'link-flags';
      flags.textContent = link.flags.join(' · ');
      item.append(flags);
    }
    els.linkList.append(item);
  }
  showDetail();
}

async function openMessage(messageId) {
  const address = activeAddress();
  if (!address) return;
  const summary = state.messages.find((message) => message.id === messageId) || null;

  els.detailSubject.textContent = summary?.subject || 'Loading…';
  els.detailFrom.textContent = summary?.from?.address || '';
  els.detailDate.textContent = summary?.createdAt ? new Date(summary.createdAt).toLocaleString() : '';
  els.detailBody.textContent = 'Loading message…';
  state.detailText = '';
  els.otpSection.hidden = true;
  els.linkSection.hidden = true;
  showDetail();

  try {
    if (!(await ensurePermission(address.providerId, true))) {
      setStatus('Grant provider access to read this message.');
      showView('inbox');
      return;
    }
    const provider = createProvider(address.providerId);
    const message = await provider.getMessage(messageId, address);
    renderDetail(message);

    if (summary && !summary.seen) {
      summary.seen = true;
      const entry = state.cache[address.id];
      if (entry) {
        const messages = entry.messages.map((item) => (item.id === messageId ? { ...item, seen: true } : item));
        const saved = await store.saveCacheEntry(address.id, messages);
        state.cache[address.id] = saved;
        state.messages = saved.messages;
      }
      provider.markSeen(messageId, address).catch(() => {});
    }
  } catch (error) {
    setStatus(toUserMessage(error));
    showView('inbox');
  }
}

function generateLocalPassword() {
  try {
    const options = {
      length: Number(els.passwordLength.value),
      lowercase: els.pwLower.checked,
      uppercase: els.pwUpper.checked,
      digits: els.pwDigits.checked,
      symbols: els.pwSymbols.checked,
    };
    const value = generatePassword(options);
    state.passwordValue = value;
    els.passwordOutput.textContent = value;
    store
      .saveSettings({ password: { ...options, length: options.length } })
      .then((settings) => {
        state.settings = settings;
      })
      .catch(() => {});
  } catch (error) {
    state.passwordValue = '';
    els.passwordOutput.textContent = '—';
    setStatus(error.message);
  }
}

async function fillOnPage() {
  const address = activeAddress();
  if (!address) return;
  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error('No active tab');
    const results = await browser.scripting.executeScript({
      target: { tabId: tab.id },
      func: fillRegistrationEmail,
      args: [address.address],
    });
    const result = results?.[0]?.result;
    if (!result?.ok) {
      setStatus('No usable email field was found on this page. Click the email field and try again.', 'warn');
      return;
    }
    toast('Email filled. Review the form before submitting.');
  } catch {
    setStatus('Firefox does not allow extensions to fill this page.', 'warn');
  }
}

function schedulePopupRefresh() {
  clearInterval(refreshTimer);
  refreshTimer = null;
  if (!state.settings.autoRefresh) return;
  const minutes = Math.max(1, Number(state.settings.refreshMinutes) || 5);
  refreshTimer = setInterval(() => {
    if (!document.hidden) refresh({ manual: false });
  }, minutes * 60_000);
}

function bindEvents() {
  els.themeToggle.addEventListener('click', async () => {
    const order = ['system', 'dark', 'light'];
    const next = order[(order.indexOf(state.settings.theme) + 1) % order.length];
    state.settings = await store.saveSettings({ theme: next });
    applyTheme();
  });

  els.openOptions.addEventListener('click', () => browser.runtime.openOptionsPage());

  els.grantPermission.addEventListener('click', async () => {
    const definition = state.providers[0];
    if (!definition) return;
    if (await ensurePermission(definition.id, true)) {
      toast('Provider access granted');
      els.permissionBanner.hidden = true;
    } else {
      setStatus('Provider access was not granted.');
    }
  });

  els.copyAddress.addEventListener('click', () => {
    const address = activeAddress();
    if (address) copyText(address.address, 'Address');
  });

  els.addressSelect.addEventListener('change', async () => {
    const selectedAddressId = els.addressSelect.value || null;
    state.activeAddressId = selectedAddressId;
    await store.setActiveAddressId(state.activeAddressId);
    renderAddressPanel();
    renderInbox();
    const inFlightRefresh = refreshPromise;
    if (inFlightRefresh) await inFlightRefresh;
    if (state.activeAddressId !== selectedAddressId) return;
    refresh({ manual: false });
  });

  els.newAddress.addEventListener('click', handleGenerate);
  els.generateEmpty.addEventListener('click', handleGenerate);
  els.refresh.addEventListener('click', () => refresh({ manual: true }));
  els.fillPage.addEventListener('click', fillOnPage);

  els.search.addEventListener('input', () => {
    state.query = els.search.value;
    renderInbox();
  });

  for (const tab of els.tabs) {
    tab.addEventListener('click', () => showView(tab.dataset.view));
    tab.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      const index = els.tabs.indexOf(tab);
      const offset = event.key === 'ArrowRight' ? 1 : -1;
      const next = els.tabs[(index + offset + els.tabs.length) % els.tabs.length];
      next.focus();
      showView(next.dataset.view);
    });
  }

  els.messageList.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-message-id]');
    if (button) openMessage(button.dataset.messageId);
  });

  els.backToInbox.addEventListener('click', () => showView('inbox'));
  els.copyMessage.addEventListener('click', () => copyText(state.detailText, 'Message'));

  els.linkList.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-url]');
    if (!button) return;
    const parsed = parseHttpUrl(button.dataset.url);
    if (!parsed.ok) {
      setStatus('That link is not a safe http(s) URL.', 'warn');
      return;
    }
    browser.tabs.create({ url: parsed.url });
    window.close();
  });

  els.statusBanner.addEventListener('click', (event) => {
    if (event.target === els.dismissStatus) setStatus('');
  });

  els.generatePassword.addEventListener('click', generateLocalPassword);
  els.copyPassword.addEventListener('click', () => copyText(state.passwordValue, 'Password'));
  els.passwordLength.addEventListener('input', () => {
    els.passwordLengthValue.textContent = els.passwordLength.value;
    if (state.view === 'passwords') generateLocalPassword();
  });
  for (const checkbox of [els.pwLower, els.pwUpper, els.pwDigits, els.pwSymbols]) {
    checkbox.addEventListener('change', () => {
      if (state.view === 'passwords') generateLocalPassword();
    });
  }

  els.providerLink.addEventListener('click', (event) => {
    event.preventDefault();
    const definition = state.providers[0];
    if (!definition) return;
    browser.tabs.create({ url: definition.homepage });
    window.close();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && activeAddress()) refresh({ manual: false });
  });
}

async function init() {
  state.providers = listProviders();
  const snapshot = await store.getSnapshot();
  state.settings = snapshot.settings;
  state.addresses = snapshot.addresses;
  state.activeAddressId = snapshot.activeAddressId;
  state.cache = await store.pruneCache();

  if (!state.addresses.some((address) => address.id === state.activeAddressId)) {
    state.activeAddressId = state.addresses[0]?.id || null;
    await store.setActiveAddressId(state.activeAddressId);
  }

  const definition = state.providers[0];
  if (definition) {
    els.providerLink.textContent = definition.attribution;
    els.providerLink.href = definition.homepage;
  }

  applyTheme();
  applyPasswordSettings();
  bindEvents();
  renderAddressPanel();
  renderInbox();
  schedulePopupRefresh();
  await updatePermissionBanner();

  if (state.addresses.length === 0) {
    setStatus('');
    return;
  }
  if (await ensurePermission(state.activeAddressId ? activeAddress()?.providerId : definition?.id, false)) {
    refresh({ manual: false });
  }
}

init().catch((error) => setStatus(toUserMessage(error)));
