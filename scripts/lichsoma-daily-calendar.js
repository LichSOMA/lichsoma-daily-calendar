import { createPanel as createClockDialog, showPanel } from "./lichsoma-dialog.js";
/**
 * LichSOMA Daily Calendar — FVTT 13/14
 *
 * 시간대(오전/오후/심야) + 일자 카운트 캘린더 모듈.
 *
 * - 캘린더 ON/OFF (모듈 설정). OFF 시 좌측 캘린더·테스크바 날짜 연동 해제
 * - 캘린더 기준 날짜 기본값: 2000/01/01
 * - 캘린더 폰트: 웹폰트 CSS를 월드 설정으로 저장하고 즉시 적용
 */

import { applyCalendarWebfontCSS, LichsomaDailyCalendarWebfontCSSEditor, SETTING_CALENDAR_WEBFONT_CSS } from './lichsoma-daily-calendar-webfont.js';
import { clockFaces } from './clock-faces.js';
import { applyCalendarTheme, CALENDAR_THEME_SETTING, registerCalendarThemeSetting } from './lichsoma-daily-calendar-theme.js';
import { createCalendarTaskbarAdapter, CALENDAR_TASKBAR_BUTTON_SELECTOR } from './lichsoma-daily-calendar-taskbar.js';
import { createAgenda, openCalendarContextMenu, closeCalendarContextMenu } from './lichsoma-daily-calendar-agenda.js';
import { createCalendarStorage } from './lichsoma-daily-calendar-storage.js';
import { createEventRequests } from './lichsoma-daily-calendar-event-requests.js';
import { presentCalendarTransition, removeDayTransition, renderClockReadout, updateTransitionWeather } from './lichsoma-daily-calendar-motion.js';
import {
  DEFAULT_PHASE_STARTS, MINUTES_PER_DAY, periodAt, phaseAt, normalizePhaseStarts, validMinute, liveMinute, formatClock, parseClock,
  shiftClock, nextPeriodOffset, utcDate, dateKey, parseDateKey, addCalendarDays, calendarDay
} from './lichsoma-daily-calendar-clock.js';

const calendarTaskbar = createCalendarTaskbarAdapter({
  onClick: () => togglePanel(),
  isActive: () => state.active,
  title: () => game.i18n.localize('LICHSOMA.DAILY_CALENDAR.SceneControlTitle')
});

const MODULE_ID = 'lichsoma-daily-calendar';
const scheduleStorage = createCalendarStorage(MODULE_ID, localize);
const eventRequests = createEventRequests({ moduleId: MODULE_ID, storage: scheduleStorage, isCalendarEnabled, localize });
const BUTTON_ICON = 'fa-solid fa-hourglass-half';

const SETTING_ENABLE_CALENDAR = 'enableCalendar';
const SETTING_TIME_OF_DAY = 'timeOfDay';
const SETTING_BASE_CALENDAR_DATE = 'baseCalendarDate';
const SETTING_CURRENT_DAY = 'currentDay';
const SETTING_CLOCK_MINUTE = 'clockMinute';
const SETTING_PHASE_STARTS = 'phaseStarts';
const SETTING_FLASHBACK = 'flashback';
const SETTING_TRACK_DAYS = 'trackDays';
const tracksDays = () => game.settings.get(MODULE_ID, SETTING_TRACK_DAYS);
const SETTING_TICKET_FONT = 'ticketFont';
let agenda;
let liveClockDialog;
let clockOperation = Promise.resolve();
let liveClockWritePending = false;
let clockRefreshTimer;
let publishedLiveClock = null;

const VALID_TIMES = new Set(['morning', 'afternoon', 'latenight']);

const CALENDAR_CONTAINER_ID = 'lichsoma-daily-calendar-container';
const SCENE_NAV_ID = 'scene-navigation';

/**
 * FVTT 13/14 compatibility helpers.
 * - v13 can pass scene controls as an array with `tools` arrays.
 * - v14 can pass scene controls as an object with `tools` records.
 * - the left UI column/navigation IDs can differ across interface versions/themes.
 */
function findSceneControl(controls, name) {
  if (!controls) return null;
  if (Array.isArray(controls)) return controls.find((c) => c?.name === name) ?? null;
  if (controls[name]) return controls[name];
  if (typeof controls === 'object') {
    return Object.values(controls).find((c) => c?.name === name) ?? null;
  }
  return null;
}

function addSceneControlTool(control, toolName, toolData) {
  if (!control) return false;
  if (!control.tools) control.tools = Array.isArray(control.tools) ? control.tools : {};

  if (Array.isArray(control.tools)) {
    const existing = control.tools.find((t) => t?.name === toolName);
    if (existing) Object.assign(existing, toolData);
    else control.tools.push({ ...toolData, name: toolName });
    return true;
  }

  const tools = control.tools;
  const order = Number.isFinite(toolData.order) ? toolData.order : Object.keys(tools).length;
  tools[toolName] = { ...toolData, name: toolName, order };
  return true;
}

function getSceneNavigationElement() {
  return (
    document.getElementById(SCENE_NAV_ID) ||
    document.getElementById('navigation') ||
    document.querySelector('#ui-left-column-2 #scene-navigation, #ui-left #scene-navigation, #ui-left #navigation, nav#scene-navigation, nav#navigation')
  );
}

function getCalendarMountParent(sceneNav) {
  return (
    document.getElementById('ui-left-column-2') ||
    sceneNav?.parentElement ||
    document.getElementById('ui-left') ||
    document.getElementById('interface') ||
    document.body
  );
}

const state = {
  active: false,
  outsideClickHandler: null,
  timeOfDay: 'morning',
  overlays: new Map(),
};

function localize(key) {
  return game?.i18n?.localize?.(key) ?? key;
}

function isOurSettingKey(setting, shortKey) {
  if (!setting?.key) return false;
  const composite = `${MODULE_ID}.${shortKey}`;
  return setting.key === composite || (setting.namespace === MODULE_ID && setting.key === shortKey);
}

function notifyGmOnly() {
  ui.notifications?.warn(localize('LICHSOMA.DAILY_CALENDAR.NotifyGMOnly'));
}

function readTimeFromWorld() {
  const v = game.settings.get(MODULE_ID, SETTING_TIME_OF_DAY);
  return VALID_TIMES.has(v) ? v : 'morning';
}

function isCalendarEnabled() {
  return Boolean(game.settings.get(MODULE_ID, SETTING_ENABLE_CALENDAR));
}

function readCurrentDay() {
  if (!isCalendarEnabled()) return 0;
  const v = game.settings.get(MODULE_ID, SETTING_CURRENT_DAY);
  const n = Number(v);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.floor(n);
}

function clockText(key) {
  return localize(`LICHSOMA.DAILY_CALENDAR.Clock.${key}`);
}

function readPhaseStarts() {
  return normalizePhaseStarts(game.settings.get(MODULE_ID, SETTING_PHASE_STARTS)) ?? DEFAULT_PHASE_STARTS;
}

class CalendarPhaseSettings extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 'ldc-phase-settings',
    window: { title: 'LICHSOMA.DAILY_CALENDAR.Clock.PhaseSettings', minimizable: false },
    position: { width: 420 }
  };

  async _renderHTML() {
    const form = document.createElement('form');
    form.className = 'ldc-phase-settings-form';
    form.innerHTML = `
      <p>${clockText('PhaseSettingsHint')}</p>
      ${Object.entries(readPhaseStarts()).map(([phase, minute]) => `
        <label>${clockText(phase)} <input type="time" name="${phase}" required step="60" value="${formatClock(minute)}"></label>
      `).join('')}
      <div class="ldc-clock-actions">
        <button type="button" data-reset>${clockText('PhaseDefaults')}</button>
        <button type="submit">${localize('LICHSOMA.DAILY_CALENDAR.Common.Save')}</button>
      </div>
      <p data-error role="alert" hidden></p>`;
    const error = form.querySelector('[data-error]');
    form.querySelector('[data-reset]').addEventListener('click', () => {
      for (const [phase, minute] of Object.entries(DEFAULT_PHASE_STARTS)) form.elements[phase].value = formatClock(minute);
      error.hidden = true;
    });
    const submit = form.querySelector('[type="submit"]');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!game.user.isGM || submit.disabled) return;
      const starts = normalizePhaseStarts(Object.fromEntries(
        Object.keys(DEFAULT_PHASE_STARTS).map(phase => [phase, parseClock(form.elements[phase].value)])
      ));
      error.hidden = Boolean(starts);
      if (!starts) {
        error.textContent = clockText('PhaseOrderError');
        return;
      }
      submit.disabled = true;
      try {
        await game.settings.set(MODULE_ID, SETTING_PHASE_STARTS, starts);
        await this.close();
      } catch (cause) {
        console.error(`[${MODULE_ID}]`, cause);
        error.textContent = clockText('SaveError');
        error.hidden = false;
      } finally {
        submit.disabled = false;
      }
    });
    return form;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }
}

function clockBaseDate() {
  const base = parseBaseDate(game.settings.get(MODULE_ID, SETTING_BASE_CALENDAR_DATE));
  return base ? utcDate(base.yy, base.mm, base.dd) : utcDate(2000, 1, 1);
}

function readLiveClock() {
  const day = readCurrentDay() || 1;
  const legacyPeriod = readTimeFromWorld();
  const minute = liveMinute(game.settings.get(MODULE_ID, SETTING_CLOCK_MINUTE), legacyPeriod);
  const date = addCalendarDays(clockBaseDate(), day - 1);
  const period = isCalendarEnabled() ? phaseAt(minute, readPhaseStarts()) : legacyPeriod;
  return { date, minute, day, period };
}

function readClock() {
  const flashback = isCalendarEnabled() && game.settings.get(MODULE_ID, SETTING_FLASHBACK);
  const flashDate = flashback?.date && parseDateKey(flashback.date);
  return flashDate && validMinute(flashback.minute)
    ? { date: flashDate, minute: flashback.minute, period: phaseAt(flashback.minute, readPhaseStarts()), flashback: true,
        filter: flashback.filter === 'sepia' ? 'sepia' : 'gray' }
    : { ...readLiveClock(), flashback: false };
}

function getWeatherWindow() {
  if (!isCalendarEnabled()) return { enabled: false };
  if (liveClockWritePending) return { suspended: true };
  const clock = readClock();
  if (clock.flashback) return { suspended: true };
  // The post-midnight part of late night still belongs to the previous day.
  const date = clock.minute < readPhaseStarts().dawn ? addCalendarDays(clock.date, -1) : clock.date;
  return { date: dateKey(date), phase: clock.period };
}

function calendarPhaseSlots() {
  const starts = Object.entries(readPhaseStarts());
  return starts.map(([phase, minute], index) => ({
    phase, label: clockText(phase), start: formatClock(minute),
    end: formatClock((starts[index + 1] ?? starts[0])[1]),
    endsNextDay: index === starts.length - 1
  }));
}

function refreshClock() {
  clearTimeout(clockRefreshTimer);
  if (liveClockWritePending) return;
  if (liveClockDialog?.open && liveClockDialog.dataset.mode !== String(readClock().flashback)) liveClockDialog.close();
  updatePanelButtons();
  if (isCalendarEnabled()) renderCalendar();
  agenda?.render();
  publishLiveClock();
  Hooks.callAll('lichsoma-daily-calendar.clockChanged');
}

function queueClockRefresh() {
  if (!game.ready || liveClockWritePending) return;
  clearTimeout(clockRefreshTimer);
  // Other clients receive day, phase and minute as separate setting updates.
  clockRefreshTimer = setTimeout(refreshClock, 65);
}

function runClockAction(action) {
  if (!game.user.isGM) return notifyGmOnly();
  clockOperation = clockOperation.then(async () => {
    if (!isCalendarEnabled()) return;
    await action(readClock());
    refreshClock();
  }).catch(error => {
    console.error(`[${MODULE_ID}]`, error);
    ui.notifications.error(clockText('SaveError'));
    refreshClock();
  });
  return clockOperation;
}

async function writeClock(date, minute, flashback, filter = readClock().filter) {
  const key = dateKey(date);
  const day = calendarDay(clockBaseDate(), date);
  if (!key || !validMinute(minute) || (!flashback && day < 1)) {
    ui.notifications.warn(clockText('InvalidDate'));
    return;
  }
  if (flashback) {
    await game.settings.set(MODULE_ID, SETTING_FLASHBACK, { date: key, minute, filter });
    return;
  }
  // External modules read these legacy settings. Only live operations may write them.
  const writes = [
    [SETTING_CURRENT_DAY, day],
    [SETTING_TIME_OF_DAY, periodAt(minute)],
    [SETTING_CLOCK_MINUTE, minute]
  ].map(([setting, value]) => ({
    setting, value, previous: game.settings.get(MODULE_ID, setting)
  })).filter(({ value, previous }) => value !== previous);
  const attempted = [];
  liveClockWritePending = true;
  try {
    for (const write of writes) {
      attempted.push(write);
      // Foundry forwards operation options to other clients on create and update.
      await game.settings.set(MODULE_ID, write.setting, write.value, {
        ldcClockPending: write !== writes.at(-1)
      });
    }
  } catch (error) {
    for (const { setting, value, previous } of attempted.reverse()) {
      if (game.settings.get(MODULE_ID, setting) === value) {
        try {
          await game.settings.set(MODULE_ID, setting, previous);
        } catch (rollbackError) {
          console.error(`[${MODULE_ID}] Clock restore failed`, rollbackError);
        }
      }
    }
    throw error;
  } finally {
    liveClockWritePending = false;
  }
}

function moveClock(getChange) {
  return runClockAction(clock => {
    const { days, minute } = shiftClock(clock.minute, getChange(clock));
    return writeClock(addCalendarDays(clock.date, days), minute, clock.flashback);
  });
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function getDaysInMonth(yyyy, mm) {
  const fullYear = Number(yyyy);
  const isLeap = (fullYear % 4 === 0 && fullYear % 100 !== 0) || fullYear % 400 === 0;
  switch (mm) {
    case 1: return 31;
    case 2: return isLeap ? 29 : 28;
    case 3: return 31;
    case 4: return 30;
    case 5: return 31;
    case 6: return 30;
    case 7: return 31;
    case 8: return 31;
    case 9: return 30;
    case 10: return 31;
    case 11: return 30;
    case 12: return 31;
    default: return 30;
  }
}

function parseBaseDate(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const m = /^(\d{4})\s*\/\s*(\d{2})\s*\/\s*(\d{2})$/.exec(trimmed);
  if (!m) return null;
  const yy = Number(m[1]);
  const mm = Number(m[2]);
  const dd = Number(m[3]);
  if (!Number.isInteger(yy) || !Number.isInteger(mm) || !Number.isInteger(dd)) return null;
  if (yy < 1) return null;
  if (mm < 1 || mm > 12) return null;
  const dim = getDaysInMonth(yy, mm);
  if (dd < 1 || dd > dim) return null;
  return { yy, mm, dd };
}

function formatI18n(key, data = {}) {
  if (typeof game?.i18n?.format === 'function') return game.i18n.format(key, data);
  let text = localize(key);
  Object.entries(data).forEach(([k, v]) => {
    text = text.replaceAll(`{${k}}`, String(v));
  });
  return text;
}

function getWeekdayLabel(date) {
  const keys = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const key = keys[date.getUTCDay()];
  return key ? localize(`LICHSOMA.DAILY_CALENDAR.Weekdays.${key}`) : '';
}

const LEGACY_PHASE_LABELS = { morning: 'Morning', afternoon: 'Afternoon', latenight: 'LateNight' };
const PHASE_ICONS = {
  dawn: 'fa-cloud-sun', morning: 'fa-sun', afternoon: 'fa-cloud-sun',
  sunset: 'fa-circle-half-stroke', evening: 'fa-moon', latenight: 'fa-star-and-crescent'
};
const OVERLAY_BY_PHASE = { dawn: 'dawn', sunset: 'afternoon', evening: 'latenight', latenight: 'latenight' };

function applyTimeOfDayOverlay(phase) {
  const type = OVERLAY_BY_PHASE[phase];
  if (type && !state.overlays.has(type)) {
    const overlay = document.createElement('div');
    overlay.id = 'ldc-' + type + '-overlay';
    overlay.className = 'ldc-time-overlay ldc-time-overlay-' + type;
    document.body.appendChild(overlay);
    state.overlays.set(type, overlay);
    // Establish the closed opacity so the first activation fades in.
    void overlay.offsetWidth;
  }
  for (const [key, overlay] of state.overlays) {
    if (key === type) overlay.dataset.phase = phase;
    overlay.classList.toggle('visible', key === type);
  }
}

async function persistTimeOfDay(value) {
  if (!game.user.isGM) {
    notifyGmOnly();
    return;
  }
  await game.settings.set(MODULE_ID, SETTING_TIME_OF_DAY, value);
  state.timeOfDay = value;
  updatePanelButtons();
}

async function navigateTime(direction) {
  if (!isCalendarEnabled()) {
    const order = ['morning', 'afternoon', 'latenight'];
    const cur = readTimeFromWorld();
    const idx = order.indexOf(cur);
    const safe = idx >= 0 ? idx : 0;
    const next = order[(safe + (direction > 0 ? 1 : -1) + order.length) % order.length];
    await persistTimeOfDay(next);
    return;
  }

  return moveClock(clock => nextPeriodOffset(clock.minute, direction, readPhaseStarts()));
}

const DAY_START = 8 * 60;
function navigateDay(direction, keepTime) {
  return runClockAction(clock => writeClock(
    addCalendarDays(clock.date, direction), keepTime ? clock.minute : DAY_START, clock.flashback
  ));
}

function setupOutsideClickHandler() {
  if (state.outsideClickHandler) {
    document.removeEventListener('click', state.outsideClickHandler);
    state.outsideClickHandler = null;
  }

  state.outsideClickHandler = (event) => {
    const panel = document.getElementById('ldc-panel');
    const taskbarButton = event.target.closest?.(CALENDAR_TASKBAR_BUTTON_SELECTOR);

    if (panel?.contains(event.target) || liveClockDialog?.contains(event.target)) return;
    if (taskbarButton && taskbarButton.contains(event.target)) return;

    togglePanel(false);
  };

  setTimeout(() => {
    document.addEventListener('click', state.outsideClickHandler);
  }, 0);
}

function refreshGmLocks() {
  const panel = document.getElementById('ldc-panel');
  if (!panel) return;
  const gm = game.user.isGM;
  panel.querySelectorAll('.ldc-time-btn').forEach((btn) => {
    btn.disabled = !gm;
    btn.style.opacity = gm ? '' : '0.55';
  });
}

function syncPanelTimeSectionLayout() {
  const panel = document.getElementById('ldc-panel');
  if (!panel) return;

  const section = panel.querySelector('.ldc-section-time');
  if (!section) return;

  const cal = isCalendarEnabled();
  section.classList.toggle('ldc-calendar-active', cal);

  const label = panel.querySelector('.ldc-day-count-label');
  if (label) {
    if (cal) {
      const clock = readClock();
      label.textContent = clock.flashback ? clockText('Flashback')
        : tracksDays() ? formatI18n('LICHSOMA.DAILY_CALENDAR.Panel.DayCount', { day: clock.day })
        : clock.date.toLocaleDateString(game.i18n.lang, { month: 'numeric', day: 'numeric', weekday: 'short', timeZone: 'UTC' });
    } else {
      label.textContent = '';
    }
  }

  const gm = game.user.isGM;
  const clock = cal ? readClock() : null;

  const prevDay = panel.querySelector('.ldc-prev-day');
  const nextDay = panel.querySelector('.ldc-next-day');
  const prevTime = panel.querySelector('.ldc-prev-time');
  const nextTime = panel.querySelector('.ldc-next-time');

  if (cal) {
    if (prevDay) prevDay.disabled = !gm || (!clock.flashback && clock.day <= 1);
    if (nextDay) nextDay.disabled = !gm;
    if (prevTime) prevTime.disabled = !gm || (!clock.flashback && clock.day <= 1
      && clock.minute + nextPeriodOffset(clock.minute, -1, readPhaseStarts()) < 0);
    if (nextTime) nextTime.disabled = !gm;
  } else {
    if (prevDay) prevDay.disabled = true;
    if (nextDay) nextDay.disabled = true;
    if (prevTime) prevTime.disabled = true;
    if (nextTime) nextTime.disabled = true;
  }
  const controls = panel.querySelector('.ldc-clock-controls');
  controls.hidden = !cal || !gm;
  if (clock) {
    renderClockReadout(controls.querySelector('output'), clock);
    for (const button of controls.querySelectorAll('[data-adjust]')) {
      button.disabled = !clock.flashback && clock.day <= 1 && clock.minute + Number(button.dataset.adjust) < 0;
    }
  }
}

function updatePanelButtons() {
  if (liveClockWritePending) return;
  const panel = document.getElementById('ldc-panel');
  if (!panel) return;

  const clock = readClock();
  state.timeOfDay = clock.period;
  if (clock.flashback) document.body.dataset.ldcFlashbackFilter = clock.filter;
  else delete document.body.dataset.ldcFlashbackFilter;
  const calendarEnabled = isCalendarEnabled();
  applyTimeOfDayOverlay(!calendarEnabled && clock.period === 'afternoon' ? 'sunset' : clock.period);
  syncPanelTimeSectionLayout();

  panel.querySelectorAll('.ldc-time-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.timeOfDay === state.timeOfDay);
    btn.setAttribute('aria-pressed', String(btn.dataset.timeOfDay === state.timeOfDay));
    const phase = btn.dataset.timeOfDay;
    const legacyKey = LEGACY_PHASE_LABELS[phase];
    btn.hidden = !calendarEnabled && !legacyKey;
    btn.title = calendarEnabled || !legacyKey ? clockText(phase) : localize(`LICHSOMA.DAILY_CALENDAR.Panel.${legacyKey}`);
    btn.querySelector('span').textContent = btn.title;
  });

  refreshGmLocks();
}

function renderClockStep(minutes, labelKey) {
  const label = clockText(labelKey);
  const magnitude = Math.abs(minutes);
  const caption = (minutes < 0 ? '−' : '+') + (magnitude === 60 ? '1h' : magnitude);
  return `<button type="button" data-adjust="${minutes}" aria-label="${label}" title="${label}">${caption}</button>`;
}

function openLiveClockDialog({ direction = 0, timeOnly = false } = {}) {
  const fixedDate = timeOnly || direction !== 0;
  const clock = readClock();
  if (!game.user.isGM || (!fixedDate && clock.flashback) || liveClockDialog?.open) return;
  const target = direction ? addCalendarDays(clock.date, direction) : clock.date;
  const dialog = createClockDialog();
  dialog.dataset.mode = String(clock.flashback);
  dialog.className = 'ldc-agenda-dialog ldc-live-clock-dialog';
  dialog.lang = game.i18n.lang;
  dialog.setAttribute('aria-labelledby', 'ldc-live-clock-title');
  dialog.innerHTML = `
    <header class="ldc-agenda-header"><h2 id="ldc-live-clock-title">${clockText('SetDateTime')}</h2></header>
    <form>
      <label>${clockText('Date')} <input type="date" name="date" required max="9999-12-31" autofocus></label>
      <label>${clockText('Time')} <input type="time" name="time" step="60" required></label>
      <div class="ldc-clock-actions">
        <button type="button" data-cancel>${localize('LICHSOMA.DAILY_CALENDAR.Common.Cancel')}</button>
        <button type="submit">${clockText('Apply')}</button>
      </div>
    </form>`;
  const form = dialog.querySelector('form');
  const submit = form.querySelector('[type="submit"]');
  if (!clock.flashback) form.elements.date.min = dateKey(clockBaseDate());
  form.elements.date.value = dateKey(target) ?? '';
  form.elements.time.value = formatClock(direction ? DAY_START : clock.minute);
  if (fixedDate) {
    form.elements.date.closest('label').hidden = timeOnly;
    dialog.querySelector('h2').textContent = timeOnly ? clockText('SetTime') : localize('LICHSOMA.DAILY_CALENDAR.Panel.' + (direction > 0 ? 'NextDay' : 'PrevDay'));
    form.elements.date.readOnly = true;
    form.elements.date.autofocus = false;
    form.elements.time.autofocus = true;
  }
  form.querySelector('[data-cancel]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (liveClockDialog === dialog) liveClockDialog = undefined;
    dialog.remove();
  }, { once: true });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const date = fixedDate ? target : parseDateKey(form.elements.date.value);
    const minute = parseClock(form.elements.time.value);
    if (!date || minute === null) return ui.notifications.warn(clockText('InvalidDate'));
    submit.disabled = true;
    try {
      await runClockAction(activeClock => {
        if (activeClock.flashback !== clock.flashback ||
            (fixedDate && dateKey(activeClock.date) !== dateKey(clock.date))) return dialog.close();
        return writeClock(date, minute, clock.flashback);
      });
      const updated = readClock();
      if (dialog.open && updated.flashback === clock.flashback && dateKey(updated.date) === dateKey(date) && updated.minute === minute) {
        dialog.close();
      }
    } finally {
      submit.disabled = false;
    }
  });
  liveClockDialog = dialog;
  document.body.append(dialog);
  showPanel(dialog);
}

function setActive(active) {
  state.active = active;

  const panel = document.getElementById('ldc-panel');
  if (panel) panel.classList.toggle('hidden', !active);
  calendarTaskbar.refreshState();

  if (!active && state.outsideClickHandler) {
    document.removeEventListener('click', state.outsideClickHandler);
    state.outsideClickHandler = null;
  } else if (active) {
    setupOutsideClickHandler();
  }
}

function togglePanel(force) {
  const next = typeof force === 'boolean' ? force : !state.active;
  state.timeOfDay = readTimeFromWorld();
  setActive(next);
  updatePanelButtons();
}

function createPanel() {
  if (document.getElementById('ldc-panel')) return;

  const panel = document.createElement('div');
  panel.id = 'ldc-panel';
  panel.className = 'ldc-panel hidden';

  panel.innerHTML = `
    <div class="ldc-content">
      <div class="ldc-section ldc-section-time">
        <div class="ldc-time-heading-calendar">
          <button type="button" class="ldc-nav-btn ldc-prev-day" aria-label="${localize('LICHSOMA.DAILY_CALENDAR.Panel.PrevDay')}" title="${localize('LICHSOMA.DAILY_CALENDAR.Panel.PrevDay')}">
            <i class="fa-solid fa-angles-left" aria-hidden="true"></i>
          </button>
          <div class="ldc-section-title ldc-day-count-label"></div>
          <button type="button" class="ldc-nav-btn ldc-next-day" aria-label="${localize('LICHSOMA.DAILY_CALENDAR.Panel.NextDay')}" title="${localize('LICHSOMA.DAILY_CALENDAR.Panel.NextDay')}">
            <i class="fa-solid fa-angles-right" aria-hidden="true"></i>
          </button>
        </div>

        <div class="ldc-clock-controls" hidden>
          <div class="ldc-clock-stepper">
            ${renderClockStep(-60, 'MinusHour')}
            ${renderClockStep(-30, 'Minus30')}
            ${renderClockStep(-15, 'Minus15')}
            <button type="button" class="ldc-edit-time" title="${clockText('SetTime')}" aria-haspopup="dialog"><output aria-live="polite"></output></button>
            ${renderClockStep(15, 'Plus15')}
            ${renderClockStep(30, 'Plus30')}
            ${renderClockStep(60, 'PlusHour')}
          </div>
        </div>
        <div class="ldc-phase-heading">
          <button type="button" class="ldc-nav-btn ldc-prev-time" aria-label="${localize('LICHSOMA.DAILY_CALENDAR.Panel.PrevTime')}" title="${localize('LICHSOMA.DAILY_CALENDAR.Panel.PrevTime')}">
            <i class="fa-solid fa-angle-left" aria-hidden="true"></i>
          </button>
          <div class="ldc-section-title">${localize('LICHSOMA.DAILY_CALENDAR.Panel.Time')}</div>
          <button type="button" class="ldc-nav-btn ldc-next-time" aria-label="${localize('LICHSOMA.DAILY_CALENDAR.Panel.NextTime')}" title="${localize('LICHSOMA.DAILY_CALENDAR.Panel.NextTime')}">
            <i class="fa-solid fa-angle-right" aria-hidden="true"></i>
          </button>
        </div>
        <div class="ldc-buttons">
          ${Object.entries(PHASE_ICONS).map(([phase, icon]) => `
            <button type="button" class="ldc-time-btn" data-time-of-day="${phase}">
              <i class="fa-solid ${icon}" aria-hidden="true"></i><span></span>
            </button>`).join('')}
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(panel);
  panel.addEventListener('pointerdown', event => {
    const button = event.target.closest('button:not(:disabled)');
    if (event.button !== 0 || !button) return;
    event.preventDefault();
    if (panel.contains(document.activeElement) && document.activeElement.matches('button')) {
      document.activeElement.blur();
    }
  });
  panel.querySelector('.ldc-edit-time').addEventListener('click', () => openLiveClockDialog({ timeOnly: true }));
  panel.querySelector('.ldc-clock-stepper').addEventListener('click', event => {
    const step = event.target.closest('[data-adjust]');
    if (step) return moveClock(() => Number(step.dataset.adjust));
  });

  for (const [selector, direction] of [['.ldc-prev-day', -1], ['.ldc-next-day', 1]]) {
    const button = panel.querySelector(selector);
    button.title += '\n' + localize('LICHSOMA.DAILY_CALENDAR.Panel.DayControls');
    button.addEventListener('click', event => {
      event.stopPropagation();
      return navigateDay(direction, event.shiftKey);
    });
    button.addEventListener('contextmenu', event => {
      event.preventDefault();
      event.stopPropagation();
      if (!button.disabled) openLiveClockDialog({ direction });
    });
  }
  for (const [selector, direction] of [['.ldc-prev-time', -1], ['.ldc-next-time', 1]]) {
    panel.querySelector(selector).addEventListener('click', () => navigateTime(direction));
  }

  panel.querySelectorAll('.ldc-time-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!isCalendarEnabled()) await persistTimeOfDay(btn.dataset.timeOfDay);
      else await runClockAction(clock => writeClock(clock.date, readPhaseStarts()[btn.dataset.timeOfDay], clock.flashback));
    });
  });

  updatePanelButtons();
}

function ensureCalendarContainer() {
  let container = document.getElementById(CALENDAR_CONTAINER_ID);
  if (container) return container;
  container = document.createElement('div');
  container.id = CALENDAR_CONTAINER_ID;
  return container;
}

function ensureCalendarDom() {
  const container = ensureCalendarContainer();
  if (container.querySelector('.ldc-ticket')) return container;
  container.innerHTML = `
    <button type="button" class="ldc-ticket">
      ${clockFaces}
      <span class="ldc-ticket-month" lang="en"></span>
      <span class="ldc-ticket-body">
        <span class="ldc-ticket-terminal-date"></span>
        <span class="ldc-ticket-main">
          <strong class="ldc-ticket-date"></strong>
          <span class="ldc-ticket-clock">
            <span class="ldc-ticket-weekday" lang="en"></span>
            <span class="ldc-ticket-conditions"></span>
            <time></time>
          </span>
        </span>
        <span class="ldc-ticket-event">
          <span class="ldc-ticket-when"></span>
          <span class="ldc-ticket-title"></span>
        </span>
      </span>
      <span class="ldc-ticket-counter"><span class="ldc-ticket-counter-prefix" lang="en">Day</span> <strong></strong></span>
    </button>`;
  const button = container.querySelector('button');
  button.addEventListener('click', () => agenda?.open());
  button.addEventListener('contextmenu', event => {
    if (!game.user.isGM) return;
    if (!readClock().flashback) {
      openCalendarContextMenu(event, [
        { label: clockText('SetDateTime'), action: () => openLiveClockDialog() },
        { label: clockText('Flashback'), action: () => agenda?.openFlashback() }
      ]);
      return;
    }
    openCalendarContextMenu(event, [{ label: clockText('EndFlashback'), action: () => runClockAction(clock => {
      if (clock.flashback) return game.settings.set(MODULE_ID, SETTING_FLASHBACK, {});
    }) }]);
  });
  return container;
}

const WEATHER_LABELS = {
  rain: 'Rain', storm: 'Storm', snow: 'Snow', blizzard: 'Blizzard', sand: 'Sand',
  fog: 'Fog', blaze: 'Blaze', 'red-fog': 'RedFog', 'blood-rain': 'BloodRain', glitch: 'Glitch'
};
const TICKET_MONTH = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' });
const TICKET_WEEKDAY = new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' });

function calendarSchedule(date, minute) {
  const key = dateKey(date);
  const event = agenda?.nextEvent(key, minute, { sameDayOnly: true });
  if (!event) return null;
  const when = event.time || clockText('AllDay');
  return { when, title: event.title, label: when + ' · ' + event.title };
}

function renderCalendar() {
  if (liveClockWritePending || !isCalendarEnabled()) return;
  const clock = readClock();
  const ticket = ensureCalendarDom().querySelector('.ldc-ticket');
  const set = (selector, value) => { ticket.querySelector(selector).textContent = value; };
  const locale = game.i18n.lang;
  ticket.lang = locale;
  ticket.classList.toggle('ldc-ticket-flashback', clock.flashback);
  ticket.classList.toggle('ldc-ticket-custom-font', game.settings.get(MODULE_ID, SETTING_TICKET_FONT) === 'custom');
  const monthLabel = TICKET_MONTH.format(clock.date);
  set('.ldc-ticket-month', monthLabel);
  ticket.classList.toggle('ldc-long-month', monthLabel.length >= 8);
  const weekday = TICKET_WEEKDAY.format(clock.date);
  set('.ldc-ticket-weekday', weekday);
  set('.ldc-ticket-terminal-date', dateKey(clock.date) + ' ' + weekday);
  const dayLabel = pad2(clock.date.getUTCDate());
  set('.ldc-ticket-date', dayLabel);
  ticket.dataset.day = dayLabel;
  const transition = renderClockReadout(ticket.querySelector('time'), clock, minute => {
    ticket.style.setProperty('--ldc-day-progress', `${minute / MINUTES_PER_DAY}turn`);
  });
  const weatherModule = 'lichsoma-weather-caster';
  const weatherActive = game.modules.get(weatherModule)?.active;
  const effect = weatherActive ? globalThis.canvas?.scene?.getFlag(weatherModule, 'weather') : null;
  const weather = weatherActive
    ? Object.hasOwn(WEATHER_LABELS, effect)
      ? localize('LICHSOMA.WEATHER_CASTER.Panel.' + WEATHER_LABELS[effect]) : clockText('ClearWeather')
    : '';
  const previousWeather = ticket.dataset.ldcWeather ?? weather;
  ticket.dataset.ldcWeather = weather;
  const conditions = [clockText(clock.period), weather].filter(Boolean).join(' · ');
  set('.ldc-ticket-conditions', conditions);
  const track = tracksDays();
  const counter = clock.flashback ? clockText('Flashback') : track ? `Day ${clock.day}` : '';
  ticket.classList.toggle('ldc-no-counter', !counter);
  const next = calendarSchedule(clock.date, clock.minute);
  const schedule = next?.label || '';
  ticket.classList.toggle('ldc-no-schedule', !next);
  ticket.setAttribute('aria-label', [
    clockText('OpenAgenda'),
    clock.date.toLocaleDateString(locale, { dateStyle: 'full', timeZone: 'UTC' }),
    formatClock(clock.minute), conditions, counter, schedule
  ].filter(Boolean).join(' · '));
  const scheduleLine = ticket.querySelector('.ldc-ticket-event');
  set('.ldc-ticket-when', next?.when || '');
  set('.ldc-ticket-title', next?.title || clockText('EmptyTicket'));
  scheduleLine.title = schedule;
  ticket.title = ticket.getAttribute('aria-label');
  // Keep the compact English weekday in the locale's date order and punctuation.
  const dateLabel = new Intl.DateTimeFormat(locale, {
    month: 'numeric', day: 'numeric', weekday: 'short', timeZone: 'UTC'
  }).formatToParts(clock.date).map(part => part.type === 'weekday' ? weekday : part.value).join('');

  for (const face of ticket.querySelectorAll('.ldc-face')) {
    for (const hand of face.querySelectorAll('[data-hand]')) {
      const degrees = clock.minute * {hour:0.5, minute:6, orbit:0.25}[hand.dataset.hand];
      hand.setAttribute('transform', hand.getAttribute('transform').replace(/rotate[(][^)]+[)]/, 'rotate('+degrees+')'));
    }
    face.querySelector('[data-date]').textContent = dateLabel;
    face.querySelector('[data-time]').textContent = formatClock(clock.minute);
    face.querySelector('[data-conditions]').textContent = conditions;
    face.querySelector('[data-event]').textContent = counter;
  }
  ticket.querySelector('.ldc-ticket-counter-prefix').hidden = clock.flashback;
  set('.ldc-ticket-counter strong', clock.flashback ? counter : track ? clock.day : '');
  if (transition) {
    const starts = readPhaseStarts();
    presentCalendarTransition(ticket, transition, clock, {
      track,
      previousWeather,
      weather,
      scheduleLabel: (date, minute) => calendarSchedule(date, minute)?.label || clockText('EmptyTicket'),
      phaseLabel: minute => clockText(phaseAt(minute, starts))
    });
  } else {
    updateTransitionWeather(document, weather);
  }
}

function syncCalendarEnabled() {
  if (!game.ready) return;
  if (isCalendarEnabled()) mountCalendarAboveSceneNav();
  else unmountCalendar();
  updatePanelButtons();
  publishLiveClock();
  Hooks.callAll('lichsoma-daily-calendar.clockChanged');
}

function unmountCalendar() {
  removeDayTransition(document);
  closeCalendarContextMenu();
  if (liveClockDialog?.open) liveClockDialog.close();
  const container = document.getElementById(CALENDAR_CONTAINER_ID);
  if (container) container.remove();
  agenda?.close();
}

function mountCalendarAboveSceneNav() {
  if (!isCalendarEnabled()) return;

  const sceneNav = getSceneNavigationElement();
  const parent = getCalendarMountParent(sceneNav);
  if (!parent) return;

  const container = ensureCalendarContainer();

  if (container.parentElement !== parent) parent.appendChild(container);
  if (sceneNav?.parentElement === parent) {
    parent.insertBefore(container, sceneNav);
  } else if (parent.firstChild && parent.firstChild !== container) {
    parent.insertBefore(container, parent.firstChild);
  } else if (!container.parentElement) {
    parent.appendChild(container);
  }

  renderCalendar();
  applyCalendarWebfontCSS();
}

// Other modules read a snapshot after the calendar settles all clock settings.
function publishLiveClock() {
  if (liveClockWritePending) return;
  publishedLiveClock = null;
  if (isCalendarEnabled()) {
    const { date, minute, period } = readLiveClock();
    publishedLiveClock = {
      date: dateKey(date), weekday: getWeekdayLabel(date),
      minute, time: formatClock(minute), phase: period, phaseLabel: clockText(period)
    };
  }
  Hooks.callAll('lichsomaDailyCalendarRefreshTaskbarStats');
}

function getLiveClock() {
  return publishedLiveClock && { ...publishedLiveClock };
}

function renderCalendarResetSettings(app, html) {
  if (!game.user?.isGM) return;
  const raw = html ?? app?.element;
  const root = raw?.jquery ? raw[0] : raw;
  const field = setting => root?.querySelector?.(`[name="${MODULE_ID}.${setting}"]`);
  const base = field(SETTING_BASE_CALENDAR_DATE)?.closest('.form-group');
  if (!base || base.dataset.ldcResetBound) return;
  base.dataset.ldcResetBound = 'true';

  const enabled = field(SETTING_ENABLE_CALENDAR);
  const canReset = () => game.user?.isGM && isCalendarEnabled() && enabled?.checked !== false;
  const t = key => localize(`LICHSOMA.DAILY_CALENDAR.Settings.Reset.${key}`);
  const actions = [{ key: 'Events', run: () => agenda.clearEvents() }];
  const weather = game.modules.get('lichsoma-weather-caster');
  if (weather?.active && typeof weather.api?.clearWeatherSchedule === 'function') {
    actions.push({ key: 'Weather', run: () => weather.api.clearWeatherSchedule() });
  }
  actions.push({ key: 'Key', run: scheduleStorage.manageKey, configure: true });

  const doc = base.ownerDocument;
  const rows = actions.map(({ key, run, configure }) => {
    const title = t(`${key}.Title`);
    const row = doc.createElement('div');
    row.className = 'form-group';
    const label = doc.createElement('label');
    label.textContent = title;
    const fields = doc.createElement('div');
    fields.className = 'form-fields';
    const button = doc.createElement('button');
    button.type = 'button';
    button.id = `${base.id || 'ldc-base-date'}-reset-${key.toLowerCase()}`;
    label.htmlFor = button.id;
    button.textContent = t(configure ? 'Key.Button' : 'Button');
    button.setAttribute('aria-label', title);
    button.addEventListener('click', async () => {
      if (!canReset()) return;
      button.disabled = true;
      try {
        if (configure) {
          await run();
          return;
        }
        const message = doc.createElement('p');
        message.textContent = t(`${key}.Confirm`);
        const confirmed = await foundry.applications.api.DialogV2.confirm({
          modal: true, rejectClose: false,
          window: { title }, content: message.outerHTML,
          yes: { label: t('Button') },
          no: { label: localize('LICHSOMA.DAILY_CALENDAR.Common.Cancel') }
        });
        if (!confirmed || !canReset()) return;
        if (await run() === false) return;
        ui.notifications?.info(t(`${key}.Done`));
      } catch (error) {
        console.error(`[${MODULE_ID}]`, error);
        ui.notifications?.error(t('Failed'));
      } finally {
        button.disabled = false;
      }
    });
    fields.append(button);
    row.append(label, fields);
    return row;
  });

  const sync = () => {
    if (canReset()) base.after(...rows);
    else rows.forEach(row => row.remove());
  };
  enabled?.addEventListener('change', sync);
  sync();
}

Hooks.on('renderSettingsConfig', renderCalendarResetSettings);

Hooks.once('init', () => {
  const calendarModule = game.modules.get(MODULE_ID);
  if (calendarModule) calendarModule.api = {
    ...calendarModule.api, getWeatherWindow, getLiveClock,
    weatherStorage: {
      read: scheduleStorage.weather,
      save: scheduleStorage.saveWeather,
      clear: scheduleStorage.clearWeather,
      saveOverride: scheduleStorage.saveWeatherOverride
    }
  };
  scheduleStorage.register();
  eventRequests.register();
  registerCalendarThemeSetting();
  game.settings.register(MODULE_ID, SETTING_TRACK_DAYS, {
    name: clockText('TrackDays'), hint: clockText('TrackDaysHint'),
    scope: 'world', config: true, type: Boolean, default: true,
    onChange: () => {
      if (!game.ready) return;
      updatePanelButtons();
      renderCalendar();
    }
  });
  game.settings.register(MODULE_ID, SETTING_TICKET_FONT, {
    name: clockText('TicketFont'), hint: clockText('TicketFontHint'),
    scope: 'client', config: true, type: String, default: 'readable',
    choices: { readable: clockText('TicketFontReadable'), custom: clockText('TicketFontCustom') },
    onChange: () => { if (game.ready) renderCalendar(); }
  });
  game.settings.register(MODULE_ID, SETTING_CLOCK_MINUTE, {
    scope: 'world', config: false, type: Number, default: -1
  });
  game.settings.register(MODULE_ID, SETTING_PHASE_STARTS, {
    scope: 'world', config: false, type: Object, default: DEFAULT_PHASE_STARTS
  });
  game.settings.registerMenu(MODULE_ID, 'phaseSettings', {
    name: clockText('PhaseSettings'), label: clockText('PhaseSettings'), hint: clockText('PhaseSettingsHint'),
    icon: 'fa-solid fa-clock', type: CalendarPhaseSettings, restricted: true
  });
  game.settings.register(MODULE_ID, SETTING_FLASHBACK, {
    scope: 'world', config: false, type: Object, default: {}
  });
  game.settings.register(MODULE_ID, SETTING_ENABLE_CALENDAR, {
    name: localize('LICHSOMA.DAILY_CALENDAR.EnableCalendar'),
    hint: localize('LICHSOMA.DAILY_CALENDAR.EnableCalendarHint'),
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
    onChange: syncCalendarEnabled,
  });

  game.settings.register(MODULE_ID, SETTING_TIME_OF_DAY, {
    name: 'LichSOMA Daily Calendar — Time',
    hint: 'World Time - Common time of day (morning/afternoon/latenight)',
    scope: 'world',
    config: false,
    type: String,
    default: 'morning',
  });

  game.settings.register(MODULE_ID, SETTING_BASE_CALENDAR_DATE, {
    name: localize('LICHSOMA.DAILY_CALENDAR.BaseCalendarDate'),
    hint: localize('LICHSOMA.DAILY_CALENDAR.BaseCalendarDateHint'),
    scope: 'world',
    config: true,
    type: String,
    default: '2000/01/01',
  });

  game.settings.register(MODULE_ID, SETTING_CURRENT_DAY, {
    name: 'LichSOMA Daily Calendar — DayCount',
    hint: '캘린더 DayCount (저장용)',
    scope: 'world',
    config: false,
    type: Number,
    default: 1,
  });

  game.settings.registerMenu(MODULE_ID, 'calendarWebfontCSSMenu', {
    name: localize('LICHSOMA.DAILY_CALENDAR.Settings.CalendarWebfont.Name'),
    label: localize('LICHSOMA.DAILY_CALENDAR.Settings.WebfontCSS.EditButton'),
    hint: localize('LICHSOMA.DAILY_CALENDAR.Settings.CalendarWebfont.Hint'),
    icon: 'fas fa-font',
    type: LichsomaDailyCalendarWebfontCSSEditor,
    restricted: true,
  });

  game.settings.register(MODULE_ID, SETTING_CALENDAR_WEBFONT_CSS, {
    name: localize('LICHSOMA.DAILY_CALENDAR.Settings.CalendarWebfont.Name'),
    hint: localize('LICHSOMA.DAILY_CALENDAR.Settings.CalendarWebfont.Hint'),
    scope: 'world',
    config: false,
    type: String,
    default: '',
    onChange: () => applyCalendarWebfontCSS(),
  });

  applyCalendarWebfontCSS();
});

Hooks.once('setup', () => {
  applyCalendarWebfontCSS();
});

Hooks.on('canvasReady', () => {
  if (game.ready && isCalendarEnabled()) mountCalendarAboveSceneNav();
  else applyCalendarWebfontCSS();
});

Hooks.on('updateUser', (user, changes = {}) => {
  // Rebuild role-specific controls on next open and clear private form contents.
  if (user.id === game.user.id && 'role' in changes) agenda?.close();
});

Hooks.on('updateScene', (scene, changed = {}) => {
  if (!game.ready || !isCalendarEnabled() || globalThis.canvas?.scene?.id !== scene.id) return;
  const moduleId = 'lichsoma-weather-caster';
  const prefix = 'flags.' + moduleId;
  if (Object.hasOwn(changed.flags ?? {}, moduleId) || Object.hasOwn(changed.flags ?? {}, '-=' + moduleId)
    || Object.keys(changed).some(key => key === prefix || key.startsWith(prefix + '.') || key === 'flags.-=' + moduleId)) {
    renderCalendar();
  }
});

Hooks.on('getSceneControlButtons', (controls) => {
  // 1.0.1의 의도 유지: GM에게만 컨트롤 버튼을 표시한다.
  if (!game.user?.isGM) return;

  const lighting = findSceneControl(controls, 'lighting');
  if (!lighting) return;

  const toolData = {
    title: 'LICHSOMA.DAILY_CALENDAR.SceneControlTitle',
    icon: BUTTON_ICON,
    button: true,
    visible: true,
    toggle: false,
    // FVTT 13 계열은 onClick, FVTT 14 계열은 onChange를 사용하는 경우가 있어 둘 다 제공한다.
    onClick: () => togglePanel(),
    onChange: () => togglePanel(),
  };

  addSceneControlTool(lighting, 'dailycalendar', toolData);
});

function onCalendarSetting(setting, options) {
  if (setting.namespace && setting.namespace !== MODULE_ID) return;

  if (options?.ldcClockPending && !liveClockWritePending) {
    // Recover even if the writing GM disconnects before the final setting.
    clearTimeout(clockRefreshTimer);
    clockRefreshTimer = setTimeout(refreshClock, 5000);
    return;
  }
  if (isOurSettingKey(setting, CALENDAR_THEME_SETTING)) {
    applyCalendarTheme();
    return;
  }

  if ([SETTING_CLOCK_MINUTE, SETTING_FLASHBACK, SETTING_PHASE_STARTS, SETTING_TIME_OF_DAY,
       SETTING_BASE_CALENDAR_DATE, SETTING_CURRENT_DAY].some(key => isOurSettingKey(setting, key))) {
    state.timeOfDay = readTimeFromWorld();
    queueClockRefresh();
  }
}
Hooks.on('createSetting', onCalendarSetting);
Hooks.on('updateSetting', (setting, changes, options) => onCalendarSetting(setting, options));

Hooks.once('ready', () => {
  applyCalendarTheme();
  applyCalendarWebfontCSS();

  state.timeOfDay = readTimeFromWorld();

  agenda = createAgenda({
    moduleId: MODULE_ID, storage: scheduleStorage, eventRequests, localize,
    getActiveDate: () => readClock().date, updateTicket: renderCalendar,
    getPhaseSlots: calendarPhaseSlots,
    getClock: readClock,
    startFlashback: (date, minute, filter) => runClockAction(() => writeClock(date, minute, true, filter))
  });
  createPanel();

  setTimeout(() => {
    try {
      if (isCalendarEnabled()) mountCalendarAboveSceneNav();
      else unmountCalendar();
    } catch (err) {
      console.warn(`[${MODULE_ID}] 캘린더 초기 표시 중 오류`, err);
    }
  }, 100);

  calendarTaskbar.initialize();
  publishLiveClock();

});
