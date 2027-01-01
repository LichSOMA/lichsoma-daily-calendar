import { createPanel, showPanel, confirmActionV2 } from "./lichsoma-dialog.js";
import { MINUTES_PER_DAY, dateKey, parseDateKey, parseClock, formatClock, utcDate, addCalendarDays } from './lichsoma-daily-calendar-clock.js';

const MONTH_GRID_DAYS = 42;
let activeContextMenu;

export function closeCalendarContextMenu() {
  activeContextMenu?.();
}

export function openCalendarContextMenu(event, items, parent = document.body) {
  event.preventDefault();
  closeCalendarContextMenu();
  const anchor = event.currentTarget;
  const keyboard = event.button !== 2 && !event.pointerType;
  const menu = document.createElement('div');
  menu.className = 'ldc-context-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', items.map(item => item.label).join(' · '));
  const listeners = new AbortController();
  const { signal } = listeners;
  const buttons = items.map(({ label, action }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.tabIndex = -1;
    button.setAttribute('role', 'menuitem');
    button.textContent = label;
    button.addEventListener('pointerdown', pointer => {
      if (pointer.button === 0) pointer.preventDefault();
    }, { signal });
    button.addEventListener('click', click => {
      closeCalendarContextMenu();
      if (click.detail === 0 && anchor.isConnected) anchor.focus({ preventScroll: true });
      void action();
    }, { signal });
    menu.append(button);
    return button;
  });
  parent.append(menu);
  const anchorRect = anchor.getBoundingClientRect();
  const x = event.clientX || anchorRect.left;
  const y = event.clientY || anchorRect.bottom;
  menu.style.left = `${Math.max(4, Math.min(x, window.innerWidth - menu.offsetWidth - 4))}px`;
  menu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - menu.offsetHeight - 4))}px`;
  activeContextMenu = () => {
    listeners.abort();
    menu.remove();
    activeContextMenu = undefined;
  };
  document.addEventListener('keydown', key => {
    if (key.key === 'Escape') {
      const restoreFocus = keyboard || menu.contains(document.activeElement);
      key.preventDefault();
      key.stopImmediatePropagation();
      closeCalendarContextMenu();
      if (restoreFocus && anchor.isConnected) anchor.focus({ preventScroll: true });
      return;
    }
    if (key.key !== 'ArrowDown' && key.key !== 'ArrowUp') return;
    key.preventDefault();
    key.stopImmediatePropagation();
    const index = buttons.indexOf(document.activeElement);
    const offset = key.key === 'ArrowDown' ? 1 : -1;
    const next = index < 0 ? (offset > 0 ? 0 : buttons.length - 1) : (index + offset + buttons.length) % buttons.length;
    buttons[next].focus();
  }, { signal, capture: true });
  document.addEventListener('pointerdown', pointer => {
    if (!menu.contains(pointer.target)) closeCalendarContextMenu();
  }, { signal, capture: true });
  menu.addEventListener('focusout', focus => {
    if (!menu.contains(focus.relatedTarget)) closeCalendarContextMenu();
  }, { signal });
  if (keyboard) buttons[0].focus();
}

export function createAgenda({ moduleId, storage, eventRequests, localize, getActiveDate, updateTicket, getClock, startFlashback, getPhaseSlots }) {
  let dialog;
  let flashbackDialog;
  let selected;
  let month;
  let editing;
  let draftId;
  const t = key => localize(`LICHSOMA.DAILY_CALENDAR.Clock.${key}`);

  function visibleEvents() {
    return storage.events().filter(event => parseDateKey(event.date));
  }

  function indexEvents() {
    const byDate = new Map();
    for (const event of visibleEvents()) {
      if (!byDate.has(event.date)) byDate.set(event.date, []);
      byDate.get(event.date).push(event);
    }
    for (const events of byDate.values()) {
      events.sort((a, b) => (a.time || '').localeCompare(b.time || '') || a.title.localeCompare(b.title));
    }
    return byDate;
  }

  function nextEvent(key, minute, { sameDayOnly = false } = {}) {
    if (!key) return null;
    const candidates = visibleEvents().flatMap(event => {
      const today = event.date === key;
      if (event.date < key || (sameDayOnly && !today)) return [];
      if (!event.time) return [{ event, order: today ? MINUTES_PER_DAY : -1 }];
      const start = parseClock(event.time);
      return start === null || (today && start < minute) ? [] : [{ event, order: start }];
    });
    candidates.sort((a, b) => a.event.date.localeCompare(b.event.date)
      || a.order - b.order || a.event.title.localeCompare(b.event.title));
    return candidates[0]?.event ?? null;
  }

  async function clearEvents() {
    if (!game.user?.isGM) return;
    const cleared = await storage.clearEvents();
    if (cleared && dialog?.open) resetEditor();
    return cleared;
  }

  function node(tag, text, className) {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function showDate(date) {
    selected = date;
    month = utcDate(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
    resetEditor();
    render();
  }

  function resetEditor() {
    editing = null;
    draftId = null;
    const form = dialog.querySelector('.ldc-event-form');
    form.reset();
    form.hidden = true;
  }

  function edit(event) {
    if (!eventRequests.canManage(event)) return;
    const form = dialog.querySelector('.ldc-event-form');
    editing = event ?? null;
    draftId = event?.id ?? foundry.utils.randomID();
    form.elements.title.value = event?.title ?? '';
    form.elements.time.value = event?.time ?? '';
    form.elements.note.value = event?.note ?? '';
    form.elements.visibility.value = event?.visibility === 'gm' ? 'gm' : 'public';
    form.querySelector('[data-delete]').hidden = !editing;
    form.hidden = false;
    form.scrollTop = 0;
    form.elements.title.focus();
  }

  function render() {
    if (!dialog?.open) return;
    closeCalendarContextMenu();
    const locale = game.i18n.lang;
    const entries = indexEvents();
    dialog.querySelector('[data-unlock-schedules]').hidden = !storage.isLocked();
    const selectedKey = dateKey(selected);
    const activeKey = dateKey(getActiveDate());
    dialog.querySelector('[data-month]').textContent = month.toLocaleDateString(locale, { year: 'numeric', month: 'long', timeZone: 'UTC' });
    dialog.querySelector('[data-date]').textContent = selected.toLocaleDateString(locale, {
      month: 'long', day: 'numeric', weekday: 'long', timeZone: 'UTC'
    });
    const grid = dialog.querySelector('.ldc-month-grid');
    grid.replaceChildren();
    const weekdays = utcDate(2024, 1, 1);
    for (let i = 0; i < 7; i++) {
      const weekday = addCalendarDays(weekdays, i).toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' });
      grid.append(node('span', weekday, 'ldc-month-weekday'));
    }
    const offset = (month.getUTCDay() + 6) % 7;
    for (let i = 0; i < MONTH_GRID_DAYS; i++) {
      const date = addCalendarDays(month, i - offset);
      const key = dateKey(date);
      if (!key || date.getUTCMonth() !== month.getUTCMonth()) {
        grid.append(node('span', date.getUTCDate(), 'ldc-month-outside'));
        continue;
      }
      const items = entries.get(key) ?? [];
      const button = node('button', '', 'ldc-month-day');
      button.type = 'button';
      button.dataset.dateKey = key;
      button.setAttribute('aria-pressed', String(key === selectedKey));
      if (key === activeKey) button.setAttribute('aria-current', 'date');
      const dayHeader = node('span', '', 'ldc-month-day-header');
      dayHeader.append(node('span', date.getUTCDate(), 'ldc-month-day-number'));
      if (items.length > 2) dayHeader.append(node('span', `+${items.length - 2}`, 'ldc-month-overflow'));
      button.append(dayHeader);
      for (const event of items.slice(0, 2)) {
        const preview = node('span', '', 'ldc-month-event');
        preview.append(node('time', event.time), node('span', event.title, 'ldc-month-event-title'));
        button.append(preview);
      }
      button.addEventListener('click', () => {
        showDate(date);
        grid.querySelector(`[data-date-key="${key}"]`)?.focus();
      });
      if (game.user.isGM) button.addEventListener('contextmenu', event => {
        openCalendarContextMenu(event, [{ label: t('Flashback'), action: () => openFlashback(date) }], dialog);
      });
      grid.append(button);
    }
    const list = dialog.querySelector('.ldc-agenda-list');
    if (list.dataset.date !== selectedKey) list.scrollTop = 0;
    list.dataset.date = selectedKey;
    list.replaceChildren();
    const items = entries.get(selectedKey) ?? [];
    if (!items.length) list.append(node('li', t('EmptyAgenda')));
    for (const event of items) {
      const row = node('li', '', 'ldc-agenda-card');
      const heading = node('div', '', 'ldc-agenda-event');
      const content = node('div', '', 'ldc-agenda-event-copy');
      content.append(node('strong', event.title));
      if (event.visibility === 'gm') content.append(node('small', t('GmOnly')));
      if (event.note) content.append(node('p', event.note));
      heading.append(node('span', event.time || t('AllDay'), 'ldc-agenda-event-time'), content);
      if (eventRequests.canManage(event)) {
        const button = node('button', t('EditEvent'));
        button.type = 'button';
        button.addEventListener('click', () => edit(event));
        heading.append(button);
      }
      row.append(heading);
      list.append(row);
    }
    const weather = dialog.querySelector('[data-agenda-weather]');
    if (weather) {
      weather.hidden = !game.user.isGM || !selectedKey || !game.modules.get('lichsoma-weather-caster')?.active;
      if (weather.hidden) weather.replaceChildren();
      else Hooks.callAll('lichsoma-daily-calendar.renderAgendaWeather', weather, { date: selectedKey, slots: getPhaseSlots() });
    }
  }

  function openFlashback(date, chooseDate = false) {
    if (!game.user.isGM || flashbackDialog?.open) return;
    const clock = getClock();
    if (!chooseDate) showDate(date);
    const popup = createPanel();
    popup.className = 'ldc-agenda-dialog ldc-flashback-dialog';
    popup.lang = game.i18n.lang;
    popup.setAttribute('aria-labelledby', 'ldc-flashback-title');
    if (!chooseDate) popup.setAttribute('aria-describedby', 'ldc-flashback-date');
    popup.innerHTML = `
      <header class="ldc-agenda-header"><h2 id="ldc-flashback-title">${t('Flashback')}</h2></header>
      ${chooseDate ? '' : '<p id="ldc-flashback-date"></p>'}
      <form class="ldc-flashback-form">
        ${chooseDate ? `<label>${t('Date')} <input type="date" name="date" min="0001-01-01" max="9999-12-31" required autofocus></label>` : ''}
        <label>${t('Time')}
          <input type="time" name="time" step="60" required ${chooseDate ? '' : 'autofocus'}>
        </label>
        <label>${t('FlashbackFilter')}
          <select name="filter"><option value="gray">${t('FilterGray')}</option><option value="sepia">${t('FilterSepia')}</option></select>
        </label>
        <div class="ldc-clock-actions">
          <button type="button" data-cancel-flashback>${localize('LICHSOMA.DAILY_CALENDAR.Common.Cancel')}</button>
          <button type="submit">${t('StartFlashback')}</button>
        </div>
      </form>`;
    const selectedKey = dateKey(date);
    const form = popup.querySelector('form');
    if (chooseDate) form.elements.date.value = selectedKey;
    else popup.querySelector('#ldc-flashback-date').textContent = date.toLocaleDateString(game.i18n.lang, {
      dateStyle: 'full', timeZone: 'UTC'
    });
    form.elements.time.value = formatClock(clock.minute);
    form.elements.filter.value = clock.filter ?? 'gray';
    popup.querySelector('[data-cancel-flashback]').addEventListener('click', () => popup.close());
    popup.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      popup.close();
    });
    popup.addEventListener('close', () => {
      popup.remove();
      if (flashbackDialog === popup) flashbackDialog = undefined;
      if (dialog?.open && !flashbackDialog) dialog.querySelector(`[data-date-key="${selectedKey}"]`)?.focus();
    }, { once: true });
    const submit = form.querySelector('[type="submit"]');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!game.user.isGM || submit.disabled) return;
      const minute = parseClock(form.elements.time.value);
      const targetDate = chooseDate ? parseDateKey(form.elements.date.value) : date;
      if (!targetDate || minute === null) return;
      const filter = form.elements.filter.value;
      submit.disabled = true;
      try {
        await startFlashback(targetDate, minute, filter);
        const next = getClock();
        if (next.flashback && dateKey(next.date) === dateKey(targetDate) && next.minute === minute && next.filter === filter) {
          if (popup.open) popup.close();
          if (dialog?.open) dialog.close();
        }
      } finally {
        submit.disabled = false;
      }
    });
    flashbackDialog = popup;
    document.body.append(popup);
    showPanel(popup);
  }

  function createDialog() {
    dialog = createPanel();
    dialog.className = 'ldc-agenda-dialog';
    dialog.lang = game.i18n.lang;
    dialog.setAttribute('aria-labelledby', 'ldc-agenda-title');
    dialog.innerHTML = `
      <header class="ldc-agenda-header"><h2 id="ldc-agenda-title">${t('Month')}</h2><button type="button" data-close aria-label="${t('Close')}">×</button></header>
      <div class="ldc-agenda-layout">
        <section>
          <div class="ldc-month-nav">
            <button type="button" data-shift="-1" aria-label="${t('PrevMonth')}">‹</button>
            <strong data-month></strong>
            <button type="button" data-shift="1" aria-label="${t('NextMonth')}">›</button>
          </div>
          <div class="ldc-month-grid"></div>
        </section>
        <section class="ldc-agenda-sidebar">
          <div class="ldc-agenda-daybar">
            <h3 data-date></h3>
            <div class="ldc-clock-actions" ${eventRequests.canManage() ? '' : 'hidden'}>
              <button type="button" data-unlock-schedules hidden>${localize('LICHSOMA.DAILY_CALENDAR.Settings.Storage.Unlock')}</button>
              <button type="button" data-new>${t('AddEvent')}</button>
            </div>
          </div>
          <ul class="ldc-agenda-list"></ul>
          <form class="ldc-event-form" hidden>
            <label>${t('EventTitle')} <input name="title" required maxlength="120"></label>
            <label>${t('EventTime')} <input type="time" name="time"></label>
            <label>${t('EventNote')} <textarea name="note" rows="3" maxlength="1000"></textarea></label>
            <label ${game.user.isGM ? '' : 'hidden'}>${t('Visibility')} <select name="visibility"><option value="public">${t('Public')}</option><option value="gm">${t('GmOnly')}</option></select></label>
            <div class="ldc-clock-actions">
              <button type="submit">${localize('LICHSOMA.DAILY_CALENDAR.Common.Save')}</button>
              <button type="button" data-cancel>${localize('LICHSOMA.DAILY_CALENDAR.Common.Cancel')}</button>
              <button type="button" data-delete hidden>${t('DeleteEvent')}</button>
            </div>
          </form>
          ${game.user.isGM && game.modules.get('lichsoma-weather-caster')?.active ? '<div data-agenda-weather></div>' : ''}
        </section>
      </div>`;
    document.body.append(dialog);
    const opened = dialog;
    dialog.addEventListener('close', () => {
      if (dialog !== opened) return;
      closeCalendarContextMenu();
      dialog.querySelector('[data-agenda-weather] details')?.removeAttribute('open');
      if (flashbackDialog?.open) flashbackDialog.close();
      editing = draftId = null;
      dialog = undefined;
    });
    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    for (const button of dialog.querySelectorAll('[data-shift]')) {
      button.addEventListener('click', () => {
        const date = utcDate(month.getUTCFullYear(), month.getUTCMonth() + 1 + Number(button.dataset.shift), 1);
        if (dateKey(date)) showDate(date);
      });
    }
    dialog.querySelector('[data-unlock-schedules]').addEventListener('click', async () => {
      try { await storage.manageKey(); }
      catch (error) {
        console.error(`[${moduleId}]`, error);
        ui.notifications?.error(t('SaveError'));
      }
    });
    dialog.querySelector('[data-new]').addEventListener('click', () => edit());
    dialog.querySelector('[data-cancel]').addEventListener('click', resetEditor);
    const form = dialog.querySelector('.ldc-event-form');
    const submit = form.querySelector('[type="submit"]');
    const remove = form.querySelector('[data-delete]');
    async function mutate(action) {
      form.elements.title.disabled = submit.disabled = remove.disabled = true;
      try {
        await action(); // The schedulesChanged hook refreshes all clients.
      } catch (error) {
        console.error(`[${moduleId}]`, error);
        ui.notifications.error(t('SaveError'));
      } finally {
        form.elements.title.disabled = submit.disabled = remove.disabled = false;
      }
    }
    remove.addEventListener('click', async () => {
      const event = editing;
      if (!event || !eventRequests.canManage(event) || remove.disabled || !await confirmActionV2(t('ConfirmDelete'))) return;
      if (!dialog?.open || event !== editing || !eventRequests.canManage(event) || remove.disabled) return;
      return mutate(async () => {
        if (await eventRequests.remove(event) && editing === event) resetEditor();
      });
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!draftId || !eventRequests.canManage(editing) || form.elements.title.disabled) return;
      const title = form.elements.title.value.trim();
      const time = form.elements.time.value;
      if (!title || (time && parseClock(time) === null)) return;
      const visibility = game.user.isGM && form.elements.visibility.value === 'gm' ? 'gm' : 'public';
      const previous = editing;
      const id = draftId;
      const savedDate = dateKey(selected);
      const data = {
        id, date: savedDate,
        title, time, visibility, note: form.elements.note.value.trim()
      };
      return mutate(async () => {
        const saved = await eventRequests.save(data, previous, id);
        if (saved && draftId === id && dateKey(selected) === savedDate && !form.hidden) resetEditor();
      });
    });
  }

  Hooks.on(`${moduleId}.schedulesChanged`, () => {
    render();
    updateTicket();
  });

  return {
    nextEvent,
    clearEvents,
    render,
    openFlashback() {
      openFlashback(getActiveDate(), true);
    },
    open() {
      if (!dialog?.isConnected) createDialog();
      if (dialog.open) showDate(getActiveDate());
      else return showPanel(dialog).then(() => { if (dialog?.open) showDate(getActiveDate()); });
    },
    close() {
      if (flashbackDialog?.open) flashbackDialog.close();
      if (dialog?.open) dialog.close();
    }
  };
}
