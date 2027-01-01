import '../vendor/tweetnacl/nacl-fast.js';

const { randomBytes, secretbox } = globalThis.nacl;
const SETTING = 'schedules';
const EMPTY_PRIVATE = () => ({ events: [], plans: {}, overrides: {} });
const encode = bytes => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
const decode = text => Uint8Array.from(atob(text), character => character.charCodeAt(0));

export function createCalendarStorage(moduleId, localize) {
  const t = key => localize(`LICHSOMA.DAILY_CALENDAR.Settings.Storage.${key}`);
  const changed = () => Hooks.callAll(`${moduleId}.schedulesChanged`);
  const read = () => game.settings.get(moduleId, SETTING);
  const isGM = () => game.user?.isGM === true;
  const keySlot = () => `${moduleId}.scheduleKey.${game.world.id}.${game.user.id}`;
  let writes = Promise.resolve();
  let keyDialog;

  function readKey() {
    if (!isGM()) return '';
    return localStorage.getItem(keySlot()) ?? '';
  }

  function openPrivate(sealed, key = readKey()) {
    if (!isGM()) return null;
    if (!sealed) return EMPTY_PRIVATE();
    if (!key) return null;
    try {
      const bytes = secretbox.open(decode(sealed.data), decode(sealed.nonce), decode(key));
      return bytes ? JSON.parse(new TextDecoder().decode(bytes)) : null;
    } catch {
      return null;
    }
  }

  async function showKeyDialog() {
    if (!isGM()) return false;
    const sealed = read().sealed;
    const key = readKey();
    const unlocked = key && openPrivate(sealed, key);
    const generate = !sealed && !unlocked;
    const input = document.createElement('input');
    input.type = 'text';
    input.name = 'scheduleKey';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('aria-label', t('Key'));
    input.readOnly = Boolean(unlocked || generate);
    const initialValue = unlocked ? key : generate ? encode(randomBytes(secretbox.keyLength)) : '';

    const content = document.createElement('div');
    const description = document.createElement('p');
    description.textContent = t(unlocked || generate ? 'KeepKey' : 'EnterKey');
    content.append(description, input);
    const result = await foundry.applications.api.DialogV2.confirm({
      window: { title: t('Key') }, content, modal: true, rejectClose: false,
      render: (_event, dialog) => { dialog.element.querySelector('[name="scheduleKey"]').value = initialValue; },
      yes: {
        label: t(unlocked ? 'Close' : generate ? 'SaveKey' : 'Unlock'),
        callback: (_event, button) => button.form.elements.scheduleKey.value.trim()
      },
      no: { label: localize('LICHSOMA.DAILY_CALENDAR.Common.Cancel') }
    });
    if (!isGM()) return 'denied';
    if (typeof result !== 'string') return 'cancelled';
    const latest = read().sealed;
    let valid = false;
    try {
      valid = decode(result).length === secretbox.keyLength && Boolean(openPrivate(latest, result));
    } catch { /* Reject malformed keys. */ }
    if (!valid) {
      ui.notifications?.error(t('InvalidKey'));
      return 'invalid';
    }
    localStorage.setItem(keySlot(), result);
    changed();
    return 'ok';
  }

  function requestKey() {
    keyDialog ??= showKeyDialog().finally(() => { keyDialog = undefined; });
    return keyDialog;
  }

  async function manageKey() { return await requestKey() === 'ok'; }

  function seal(data) {
    if (!data.events.length && !Object.keys(data.plans).length && !Object.keys(data.overrides).length) return null;
    const nonce = randomBytes(secretbox.nonceLength);
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    return { nonce: encode(nonce), data: encode(secretbox(bytes, nonce, decode(readKey()))) };
  }

  // Compare the user's editing snapshot with the latest known world state.
  // This is not a server-side lock across two simultaneous GM writes.
  function unchanged(current, previous) {
    return !!current && ['date','time','title','note'].every(key =>
      (current[key] ?? '') === (previous[key] ?? ''));
  }

  function conflict() {
    ui.notifications?.warn(localize('LICHSOMA.DAILY_CALENDAR.Clock.EventConflict'));
    return false;
  }

  // One world write moves an event between public and private storage together.
  function write(change, { privateData = false, createPrivate = false, onDecline } = {}) {
    const operation = writes.then(async () => {
      if (!isGM()) return false;
      if (privateData && (!openPrivate(read().sealed) || (createPrivate && !readKey()))) {
        const status = await requestKey();
        if (status !== 'ok') {
          onDecline?.(status);
          return false;
        }
        if (!isGM()) return false;
      }
      const state = read();
      const hidden = privateData ? openPrivate(state.sealed) : null;
      if (privateData && !hidden) return false;
      const events = [...state.events];
      const result = change(events, hidden);
      if (result !== undefined) return result;
      await game.settings.set(moduleId, SETTING, { events, sealed: privateData ? seal(hidden) : state.sealed });
      return true;
    });
    writes = operation.catch(() => {});
    return operation;
  }

  return {
    register() {
      game.settings.register(moduleId, SETTING, {
        scope: 'world', config: false, type: Object, default: { events: [], sealed: null }, onChange: changed
      });
    },
    manageKey,
    isLocked: () => isGM() && !openPrivate(read().sealed),
    events() {
      const state = read();
      return [...state.events, ...(openPrivate(state.sealed)?.events ?? [])];
    },
    saveEvent(event, previous) {
      const { visibility } = event;
      return write((events, hidden) => {
        let attribution = { createdBy: game.user.id };
        if (previous) {
          const originals = previous.visibility === 'gm' ? hidden.events : events;
          const index = originals.findIndex(item => item.id === previous.id);
          if (!unchanged(originals[index], previous)) return conflict();
          const [original] = originals.splice(index, 1);
          attribution = { createdBy: original.createdBy, creationRequest: original.creationRequest };
        }
        const target = visibility === 'gm' ? hidden.events : events;
        target.push({ ...event, ...attribution });
      }, { privateData: visibility === 'gm' || previous?.visibility === 'gm', createPrivate: visibility === 'gm' });
    },
    applyPlayerRequest({ operation, id, event, userId, previous }, ready) {
      return write(events => {
        if (!ready()) return 'unavailable';
        const sender = game.users.get(userId);
        if (!sender?.active || sender.isGM || !sender.hasPermission('QUERY_USER')) return false;
        if (operation === 'create') {
          const existing = events.find(item => item.createdBy === userId && item.creationRequest === id);
          if (existing) return Object.keys(event).every(key => existing[key] === event[key]);
          events.push({ ...event, id: foundry.utils.randomID(), visibility: 'public', createdBy: userId, creationRequest: id });
          return;
        }
        const index = events.findIndex(item => item.id === id && item.visibility === 'public' && item.createdBy === userId);
        if (index === -1) return false;
        if (previous && !unchanged(events[index], previous)) return 'conflict';
        if (operation === 'update') events[index] = { ...events[index], ...event };
        else events.splice(index, 1);
      });
    },
    deleteEvent(event) {
      return write((events, hidden) => {
        const source = event.visibility === 'gm' ? hidden.events : events;
        const index = source.findIndex(item => item.id === event.id);
        if (!unchanged(source[index], event)) return conflict();
        source.splice(index, 1);
      }, { privateData: event.visibility === 'gm' });
    },
    clearEvents() {
      return write((events, hidden) => {
        events.length = 0;
        hidden.events.length = 0;
      }, { privateData: true });
    },
    weather() {
      const hidden = openPrivate(read().sealed);
      return hidden && { plans: hidden.plans, overrides: hidden.overrides };
    },
    saveWeather(date, phase, value, onDecline) {
      return write((_events, { plans }) => {
        if (value) (plans[date] ??= {})[phase] = value;
        else {
          if (!Object.hasOwn(plans[date] ?? {}, phase)) return false;
          delete plans[date][phase];
          if (!Object.keys(plans[date]).length) delete plans[date];
        }
      }, { privateData: true, createPrivate: Boolean(value), onDecline });
    },
    clearWeather() {
      return write((_events, hidden) => { hidden.plans = {}; }, { privateData: true });
    },
    saveWeatherOverride(id, value) {
      return write((_events, { overrides }) => {
        if (value) overrides[id] = value;
        else delete overrides[id];
      }, { privateData: true });
    }
  };
}
