/**
 * Polls every saved address once, sequentially to respect provider limits.
 * A second call while a poll is running returns the same promise, so timers
 * and manual refreshes can never overlap.
 */
export function createPoller({
  getAddresses,
  createProvider,
  onNewMessages,
  seen = new Set(),
  persistSeen = async () => {},
  onError = () => {},
}) {
  let running = null;

  async function run() {
    const addresses = await getAddresses();
    const result = { checked: 0, newMessages: 0, errors: [] };
    const newKeys = [];

    for (const address of addresses) {
      try {
        const provider = createProvider(address.providerId);
        if (!provider || !provider.capabilities?.listMessages) continue;

        const messages = await provider.listMessages(address);
        result.checked += 1;

        const fresh = messages.filter((message) => !seen.has(`${address.id}:${message.id}`));
        if (fresh.length > 0) {
          await onNewMessages(address, fresh);
          for (const message of fresh) {
            const key = `${address.id}:${message.id}`;
            seen.add(key);
            newKeys.push(key);
          }
          result.newMessages += fresh.length;
        }
      } catch (error) {
        result.errors.push({ addressId: address.id, code: error?.code || 'unknown' });
        onError(error, address);
      }
    }

    if (newKeys.length > 0) await persistSeen(newKeys);
    return result;
  }

  return {
    poll() {
      if (running) return running;
      running = run().finally(() => {
        running = null;
      });
      return running;
    },
    isRunning() {
      return Boolean(running);
    },
  };
}
