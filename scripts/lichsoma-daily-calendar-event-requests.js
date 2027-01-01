import { parseClock, parseDateKey } from './lichsoma-daily-calendar-clock.js';

const validId = id => typeof id === 'string' && id.length === 16 && /^[a-zA-Z0-9]+$/.test(id);
const permitsQuery = user => user?.hasPermission('QUERY_USER');

function publicEventData(data) {
  if (!data || typeof data.title !== 'string' || typeof data.note !== 'string'
    || typeof data.date !== 'string' || typeof data.time !== 'string') return null;
  const { date, time } = data;
  const title = data.title.trim();
  const note = data.note.trim();
  if (!title || title.length > 120 || note.length > 1000 || !parseDateKey(date)
    || (time !== '' && parseClock(time) === null)) return null;
  return { date, time, title, note };
}

export function createEventRequests({ moduleId, storage, isCalendarEnabled, localize }) {
  const query = `${moduleId}.publicEvent`;
  const supported = () => game.release.generation >= 14;
  const activeGM = () => game.users.activeGM;
  const canManage = event => game.user.isGM || (supported()
    && (!event || (event.visibility === 'public' && event.createdBy === game.user.id)));

  async function send(operation, id, event, previous) {
    const gm = activeGM();
    const warn = key => ui.notifications?.warn(localize(`LICHSOMA.DAILY_CALENDAR.Clock.${key}`));
    if (!gm?.active || !gm.hasPermission('SETTINGS_MODIFY')) {
      warn('EventNeedsGM');
      return false;
    }
    if (!permitsQuery(game.user)) {
      warn('EventQueryPermission');
      return false;
    }
    let result;
    try {
      result = await gm.query(query, { operation, id, event: event && publicEventData(event), previous: previous && publicEventData(previous) }, { timeout: 10000 });
    } catch {
      warn('EventRequestFailed');
      return false;
    }
    if (result === true) return true;
    if (result === 'unavailable') warn('EventNeedsGM');
    else if (result === 'conflict') warn('EventConflict');
    else warn('EventRequestDenied');
    return false;
  }

  return {
    register() {
      if (!supported()) return;
      CONFIG.queries[query] = async (request, { user } = {}) => {
        const ready = () => game.ready && isCalendarEnabled() && game.user.isGM
          && game.user.hasPermission('SETTINGS_MODIFY') && activeGM()?.id === game.user.id;
        if (!ready()) return 'unavailable';
        const sender = user && game.users.get(user.id);
        if (!sender?.active || sender.isGM || !permitsQuery(sender) || !validId(request?.id)) return false;
        const { operation, id } = request;
        if (!['create', 'update', 'delete'].includes(operation)) return false;
        const event = operation === 'delete' ? null : publicEventData(request.event);
        if (operation !== 'delete' && !event) return false;
        const previous = request.previous && publicEventData(request.previous);
        if (request.previous && !previous) return false;
        return storage.applyPlayerRequest({ operation, id, event, previous, userId: sender.id }, ready);
      };
    },
    canManage,
    save(event, previous, draftId) {
      if (!canManage(previous)) return false;
      if (game.user.isGM) return storage.saveEvent(event, previous);
      return send(previous ? 'update' : 'create', previous?.id ?? draftId, event, previous);
    },
    remove(event) {
      if (!canManage(event)) return false;
      if (game.user.isGM) return storage.deleteEvent(event);
      return send('delete', event.id, null, event);
    }
  };
}
