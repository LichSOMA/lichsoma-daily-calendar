import { formatClock, MINUTES_PER_DAY } from './lichsoma-daily-calendar-clock.js';

const readouts = new WeakMap();
const overlays = new WeakMap();
const SHORT_MOVE_MINUTES = 15;
const SHORT_TICK_MS = 52;
const LONG_SWEEP_MS = 700;
const MAX_LONG_TICKS = 24;
const STRIKE_AT_MS = 360;
const ARRIVE_AT_MS = 720;
const OVERLAY_MS = 2450;
const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = MINUTES_PER_DAY * MS_PER_MINUTE;

function minuteOfDay(absoluteMinute) {
  return ((absoluteMinute % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

function absoluteMinute(clock) {
  return Math.floor(clock.date.getTime() / MS_PER_MINUTE) + clock.minute;
}

function createClockPainter(element, dualFormat) {
  if (!dualFormat) return minute => { element.textContent = formatClock(minute); };

  // Keep both visual formats ready so a live theme change only needs CSS.
  element.innerHTML = '<span class="ldc-clock-24h"></span><span class="ldc-clock-12h">'
    + '<span class="ldc-clock-12h-number"></span><span class="ldc-clock-meridiem"></span></span>';
  const standard = element.querySelector('.ldc-clock-24h');
  const number = element.querySelector('.ldc-clock-12h-number');
  const meridiem = element.querySelector('.ldc-clock-meridiem');
  return minute => {
    const hours = Math.floor(minute / 60);
    standard.textContent = formatClock(minute);
    number.textContent = formatClock((hours % 12 || 12) * 60 + minute % 60);
    meridiem.textContent = hours < 12 ? 'AM' : 'PM';
  };
}

/** Update display text only. Clock settings and the world clock never read this value. */
function sweep(element, from, to, { delay = 0, duration = LONG_SWEEP_MS, onTick }) {
  const view = element.ownerDocument.defaultView;
  const distance = Math.abs(to - from);
  const direction = Math.sign(to - from);
  const shortMove = distance <= SHORT_MOVE_MINUTES;
  const sampleCount = Math.min(distance, MAX_LONG_TICKS);
  let start;
  let lastTick;
  let step = 0;
  let frame;

  onTick(from);
  if (!distance) return () => {};

  function tick(now) {
    if (!element.isConnected) return;
    if (element.ownerDocument.hidden) {
      onTick(to);
      return;
    }
    start ??= now + delay;
    lastTick ??= start;
    if (now >= start) {
      if (shortMove && now - lastTick >= SHORT_TICK_MS) {
        lastTick = now;
        step += 1;
        onTick(from + direction * step);
      } else if (!shortMove) {
        const progress = Math.min(1, (now - start) / duration);
        const sample = Math.floor((1 - (1 - progress) ** 2) * sampleCount);
        if (sample > step) {
          step = sample;
          onTick(from + direction * Math.round(distance * step / sampleCount));
        }
      }
    }
    if (step < (shortMove ? distance : sampleCount)) frame = view.requestAnimationFrame(tick);
  }
  frame = view.requestAnimationFrame(tick);
  return () => view.cancelAnimationFrame(frame);
}

export function renderClockReadout(element, clock, onDisplay) {
  const target = absoluteMinute(clock);
  const previous = readouts.get(element);
  if (previous?.target === target && previous.flashback === clock.flashback) return null;

  previous?.cancel?.();
  const state = { target, shown: target, day: clock.date.getTime(), dayNumber: clock.day, flashback: clock.flashback };
  const value = formatClock(clock.minute);
  readouts.set(element, state);
  const ticketClock = element.localName === 'time';
  if (ticketClock) element.dateTime = value;

  const contextChanged = !!previous && previous.flashback !== clock.flashback;
  const visibleUpdate = !!previous && !element.ownerDocument.hidden;
  const shouldSweep = visibleUpdate && !contextChanged;
  if (!ticketClock && !shouldSweep) {
    element.textContent = value;
  } else {
    const accessible = element.ownerDocument.createElement('span');
    accessible.className = 'ldc-clock-final-value';
    accessible.textContent = value;
    const visual = element.ownerDocument.createElement('span');
    visual.setAttribute('aria-hidden', 'true');
    element.replaceChildren(accessible, visual);
    const paint = createClockPainter(visual, ticketClock);
    const showMinute = minute => {
      state.shown = minute;
      const displayMinute = minuteOfDay(minute);
      paint(displayMinute);
      onDisplay?.(displayMinute);
    };
    if (shouldSweep) state.cancel = sweep(visual, previous.shown, target, { onTick: showMinute });
    else showMinute(target);
  }
  if (visibleUpdate && contextChanged) {
    element.animate([{ opacity: .55 }, { opacity: 1 }], { duration: 220 });
  }

  return previous && {
    from: previous.target,
    to: target,
    fromDayNumber: previous.dayNumber,
    dayChanged: previous.day !== state.day,
    contextChanged,
    visible: visibleUpdate
  };
}

function describeElapsed(minutes, locale) {
  let remainder = Math.abs(minutes);
  const parts = [];
  for (const [unit, size] of [['day', MINUTES_PER_DAY], ['hour', 60], ['minute', 1]]) {
    const count = Math.floor(remainder / size);
    if (count) {
      parts.push(new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' }).format(count));
      remainder %= size;
    }
  }
  return (minutes < 0 ? '−' : '+') + parts.join(' ');
}

function twoDigitDay(date) {
  return String(date.getUTCDate()).padStart(2, '0');
}

function populateDayStrip(strip, departure, arrival, locale) {
  const from = Math.floor(departure.getTime() / MS_PER_DAY);
  const to = Math.floor(arrival.getTime() / MS_PER_DAY);
  // Keep one extra date beyond each edge of the five-slot viewport.
  const days = from < to
    ? [from - 2, from - 1, from, to, to + 1, to + 2, to + 3]
    : [to - 3, to - 2, to - 1, to, from, from + 1, from + 2];
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const doc = strip.ownerDocument;
  const changed = [];
  for (const day of days) {
    const date = new Date(day * MS_PER_DAY);
    const slot = doc.createElement('li');
    const number = doc.createElement('strong');
    const label = doc.createElement('span');
    if (day === from) slot.dataset.role = 'source';
    if (day === to) slot.dataset.role = 'target';
    const pastBefore = day < from;
    const pastAfter = day < to;
    slot.toggleAttribute('data-past', pastBefore);
    if (pastBefore !== pastAfter) changed.push({ slot, pastAfter });
    slot.dataset.date = date.toISOString().split('T')[0];
    number.textContent = twoDigitDay(date);
    label.textContent = weekday.format(date);
    slot.append(number, label);
    strip.append(slot);
  }
  return () => {
    for (const { slot, pastAfter } of changed) {
      slot.toggleAttribute('data-past', pastAfter);
      slot.dataset.stroke = pastAfter ? 'draw' : 'erase';
    }
  };
}

function createTransitionCard(doc, role, { date, time, day, dateLabel, phaseLabel, weather, schedule, elapsed = '' }) {
  const card = doc.createElement('div');
  card.className = 'ldc-day-transition-card';
  card.dataset.role = role;
  card.innerHTML = '<div class="ldc-day-transition-dial"><strong></strong></div>'
    + '<div class="ldc-day-transition-info"><div class="ldc-day-transition-heading">'
    + '<span class="ldc-day-transition-label"></span><span class="ldc-day-transition-status">'
    + '<span class="ldc-day-transition-phase"></span><span class="ldc-day-transition-weather"></span></span></div>'
    + '<time class="ldc-day-transition-time"></time><div class="ldc-day-transition-meta">'
    + '<span class="ldc-day-transition-count"></span><span class="ldc-day-transition-elapsed" hidden></span></div></div>'
    + '<div class="ldc-day-transition-event"><i class="fa-solid fa-calendar-day" aria-hidden="true"></i><span></span></div>';
  card.querySelector('.ldc-day-transition-dial strong').textContent = twoDigitDay(date);
  card.querySelector('.ldc-day-transition-label').textContent = dateLabel.format(date);
  const count = card.querySelector('.ldc-day-transition-count');
  if (day == null) count.remove();
  else count.textContent = 'Day ' + day;
  card.querySelector('.ldc-day-transition-weather').textContent = weather;
  const duration = card.querySelector('.ldc-day-transition-elapsed');
  duration.textContent = elapsed;
  duration.hidden = !elapsed;
  card.querySelector('.ldc-day-transition-event span').textContent = schedule;
  const readout = card.querySelector('time');
  const paint = createClockPainter(readout, true);
  const phase = card.querySelector('.ldc-day-transition-phase');
  const showMinute = absolute => {
    const minute = minuteOfDay(absolute);
    paint(minute);
    const label = phaseLabel(minute);
    if (phase.textContent !== label) phase.textContent = label;
  };
  showMinute(time);
  return { card, readout, showMinute };
}

export function removeDayTransition(doc) {
  overlays.get(doc)?.();
  overlays.delete(doc);
}

export function updateTransitionWeather(doc, weather) {
  const label = doc.querySelector('.ldc-day-transition-card[data-role="target"] .ldc-day-transition-weather');
  if (label && label.textContent !== weather) label.textContent = weather;
}

export function presentCalendarTransition(ticket, change, clock, details) {
  if (!change) return;
  const doc = ticket.ownerDocument;
  const view = doc.defaultView;
  removeDayTransition(doc);
  if (!change.visible || !change.dayChanged || change.contextChanged || clock.flashback) return;

  const theme = doc.body.dataset.ldcTheme || 'simple';
  const terminal = theme === 'terminal-green' || theme === 'terminal-red';
  const overlay = doc.createElement('div');
  overlay.className = 'ldc-day-transition';
  overlay.dataset.theme = theme;
  overlay.dataset.style = terminal ? 'terminal' : theme === 'orbital' ? 'sci-fi' : 'ticket';
  overlay.dataset.direction = change.to < change.from ? 'backward' : 'forward';
  overlay.dataset.stage = 'departure';
  overlay.style.setProperty('--ldc-transition-duration', OVERLAY_MS + 'ms');
  // The transition mounts on body, outside the themed or customized ticket.
  const conditionFont = view.getComputedStyle(ticket).getPropertyValue('--ticket-display-font');
  if (conditionFont) overlay.style.setProperty('--ldc-condition-font', conditionFont);
  overlay.lang = ticket.lang;
  overlay.setAttribute('aria-hidden', 'true');
  overlay.innerHTML = '<div class="ldc-day-transition-track">'
    + '<div class="ldc-day-transition-rail"><ol class="ldc-day-transition-days"></ol></div>'
    + '<div class="ldc-day-transition-cards"></div></div>';

  const locale = ticket.lang || undefined;
  const dateLabel = new Intl.DateTimeFormat(locale, {
    weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC'
  });
  const departure = new Date(change.from * MS_PER_MINUTE);
  const updatePastDates = populateDayStrip(overlay.querySelector('.ldc-day-transition-days'), departure, clock.date, locale);
  const source = createTransitionCard(doc, 'source', {
    date: departure, time: change.from, day: details.track === false ? null : change.fromDayNumber, dateLabel, phaseLabel: details.phaseLabel,
    weather: details.previousWeather, schedule: details.scheduleLabel(departure, minuteOfDay(change.from))
  });
  const target = createTransitionCard(doc, 'target', {
    date: clock.date, time: change.to, day: details.track === false ? null : clock.day, dateLabel, phaseLabel: details.phaseLabel,
    weather: details.weather, schedule: details.scheduleLabel(clock.date, clock.minute), elapsed: describeElapsed(change.to - change.from, locale)
  });
  overlay.querySelector('.ldc-day-transition-cards').append(source.card, target.card);

  doc.body.append(overlay);
  const cancelSweep = sweep(target.readout, change.from, change.to, {
    delay: ARRIVE_AT_MS, duration: 680, onTick: target.showMinute
  });
  const removeWhenHidden = () => {
    if (doc.hidden) removeDayTransition(doc);
  };
  const timers = [
    view.setTimeout(() => {
      updatePastDates();
      overlay.dataset.stage = 'strike';
    }, STRIKE_AT_MS),
    view.setTimeout(() => { overlay.dataset.stage = 'arrival'; }, ARRIVE_AT_MS),
    view.setTimeout(() => removeDayTransition(doc), OVERLAY_MS)
  ];
  doc.addEventListener('visibilitychange', removeWhenHidden);
  overlays.set(doc, () => {
    cancelSweep();
    for (const timer of timers) view.clearTimeout(timer);
    doc.removeEventListener('visibilitychange', removeWhenHidden);
    overlay.remove();
  });
}
