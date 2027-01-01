const MODULE_ID = 'lichsoma-daily-calendar';
const CALENDAR_CONTAINER_ID = MODULE_ID + '-container';
const localize = key => game.i18n.localize(key);
export const SETTING_CALENDAR_WEBFONT_CSS = 'calendarWebfontCSS';
const WEBFONT_STYLE_ID = 'lichsoma-daily-calendar-webfont-css';

function stripWebfontCssComments(cssText) {
  return String(cssText ?? "").replace(/\/\*[\s\S]*?\*\//g, " ");
}

function extractPreferredWebfontBlock(cssText) {
  const css = stripWebfontCssComments(cssText);
  const marker = css.match(/\.(?:lichsoma-webfont-settings|lichsoma-webfont-family-marker)\s*\{([\s\S]*?)\}/i);
  return marker?.[1] || "";
}

function extractWebfontDeclaration(cssText, propertyName) {
  const css = stripWebfontCssComments(cssText);
  const escaped = String(propertyName).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`${escaped}\\s*:\\s*([^;}{]+)`, "i");
  const preferred = extractPreferredWebfontBlock(css);
  const match = (preferred && preferred.match(pattern)) || css.match(pattern);
  return String(match?.[1] ?? "").replace(/\s*!important\s*$/i, "").trim();
}

function normalizeWebfontFamily(value) {
  let text = String(value ?? "").split(",")[0]?.trim() ?? "";
  while (text.length >= 2) {
    const first = text[0];
    const last = text[text.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) text = text.slice(1, -1).trim();
    else break;
  }
  return text;
}

function quoteWebfontFamily(value) {
  const family = normalizeWebfontFamily(value);
  return family ? `"${family.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"` : "";
}

function normalizeWebfontWeight(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  if (/^(?:normal|bold|bolder|lighter)$/i.test(text)) return text.toLowerCase();
  if (/^var\(.+\)$/i.test(text)) return text;
  if (/^\d{1,4}$/.test(text)) {
    const numeric = Number(text);
    return numeric >= 1 && numeric <= 1000 ? String(numeric) : "";
  }
  return "";
}

function normalizeWebfontStyle(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  if (/^(?:normal|italic)$/i.test(text)) return text.toLowerCase();
  if (/^oblique(?:\s+-?(?:\d+(?:\.\d+)?|\.\d+)(?:deg|grad|rad|turn))?$/i.test(text)) return text;
  if (/^var\(.+\)$/i.test(text)) return text;
  return "";
}

function normalizeWebfontVariationSettings(value) {
  const text = String(value ?? "").trim();
  if (!text || /[{};]/.test(text)) return "";
  return text;
}

function extractWebfontPresentation(cssText) {
  return {
    family: normalizeWebfontFamily(extractWebfontDeclaration(cssText, "font-family")),
    weight: normalizeWebfontWeight(extractWebfontDeclaration(cssText, "font-weight")),
    style: normalizeWebfontStyle(extractWebfontDeclaration(cssText, "font-style")),
    variationSettings: normalizeWebfontVariationSettings(extractWebfontDeclaration(cssText, "font-variation-settings"))
  };
}

export class LichsomaDailyCalendarWebfontCSSEditor extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 'lichsoma-daily-calendar-webfont-css-editor',
    classes: ['lichsoma-daily-calendar-css-editor'],
    tag: 'div',
    window: {
      frame: true,
      positioned: true,
      title: 'LICHSOMA.DAILY_CALENDAR.Settings.WebfontCSS.Title',
      resizable: true,
      minimizable: false,
    },
    position: {
      width: 800,
      height: 600,
    },
  };

  editor = null;
  _resizeObserver = null;

  async _prepareContext(_options) {
    return {
      css: game.settings.get(MODULE_ID, SETTING_CALENDAR_WEBFONT_CSS) || '',
      label: localize('LICHSOMA.DAILY_CALENDAR.Settings.WebfontCSS.CSSLabel'),
      save: localize('LICHSOMA.DAILY_CALENDAR.Common.Save'),
      cancel: localize('LICHSOMA.DAILY_CALENDAR.Common.Cancel'),
    };
  }

  async _renderHTML(context, _options) {
    const form = document.createElement('form');
    form.classList.add('lichsoma-daily-calendar-css-editor-form');
    form.innerHTML = `
      <div class="form-group lichsoma-daily-calendar-css-editor-main">
        <label>${context.label}</label>
        <textarea name="css" rows="20" spellcheck="false"></textarea>
      </div>
      <div class="form-group lichsoma-daily-calendar-css-editor-actions">
        <button type="button" class="save-css">${context.save}</button>
        <button type="button" class="cancel-css">${context.cancel}</button>
      </div>
    `;
    const textarea = form.querySelector('textarea[name="css"]');
    if (textarea) textarea.value = context.css ?? '';
    return form;
  }

  _replaceHTML(result, content, _options) {
    content.replaceChildren(result);
  }

  async _onFirstRender(_context, _options) {
    const form = this.element.querySelector('form.lichsoma-daily-calendar-css-editor-form');
    const textarea = form?.querySelector('textarea[name="css"]');
    if (!form || !textarea) return;

    const CodeMirrorClass = window.CodeMirror || CONFIG.CM?.CodeMirror;
    if (CodeMirrorClass) {
      const editor = CodeMirrorClass.fromTextArea(textarea, {
        mode: 'css',
        theme: 'foundry',
        lineNumbers: true,
        indentUnit: 2,
        tabSize: 2,
        lineWrapping: true,
        autofocus: true,
        extraKeys: {
          'Ctrl-S': () => void this._onSave(),
          'Cmd-S': () => void this._onSave(),
        },
      });
      this.editor = editor;
      this._resizeObserver = new ResizeObserver(() => setTimeout(() => editor.refresh(), 100));
      this._resizeObserver.observe(this.element);
    }

    form.querySelector('.save-css')?.addEventListener('click', (event) => {
      event.preventDefault();
      void this._onSave();
    });
    form.querySelector('.cancel-css')?.addEventListener('click', (event) => {
      event.preventDefault();
      void this.close();
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void this._onSave();
    });
  }

  async _onClose(_options) {
    this._resizeObserver?.disconnect();
    this._resizeObserver = null;
    if (this.editor) {
      try {
        this.editor.toTextArea();
      } catch (_error) {
        // no-op
      }
      this.editor = null;
    }
  }

  async _onSave() {
    try {
      const css = this.editor?.getValue?.()
        ?? this.element.querySelector('textarea[name="css"]')?.value
        ?? '';
      await game.settings.set(MODULE_ID, SETTING_CALENDAR_WEBFONT_CSS, css);
      ui.notifications.info(localize('LICHSOMA.DAILY_CALENDAR.Settings.WebfontCSS.Saved'));
      await this.close();
    } catch (error) {
      console.error(`[${MODULE_ID}] Webfont CSS save failed`, error);
      ui.notifications.error(localize('LICHSOMA.DAILY_CALENDAR.Settings.WebfontCSS.SaveFailed'));
    }
  }
}

let _calendarWebfontProfile = { family: '', weight: '', style: '', variationSettings: '' };

function applyCalendarFontInline(profile = _calendarWebfontProfile) {
  const container = document.getElementById(CALENDAR_CONTAINER_ID);
  if (!container) return;
  const declarations = {
    'font-family': profile.family && quoteWebfontFamily(profile.family),
    'font-weight': profile.weight,
    'font-style': profile.style,
    'font-variation-settings': profile.variationSettings,
    'font-synthesis': Object.values(profile).some(Boolean) ? 'weight style' : ''
  };
  for (const [name, value] of Object.entries(declarations)) {
    if (value) container.style.setProperty(name, value, 'important');
    else container.style.removeProperty(name);
  }
}

export function applyCalendarWebfontCSS() {
  let css = '';
  try {
    css = String(game.settings.get(MODULE_ID, SETTING_CALENDAR_WEBFONT_CSS) ?? '').trim();
  } catch (_) {
    css = '';
  }

  let style = document.getElementById(WEBFONT_STYLE_ID);
  if (!css) {
    style?.remove();
    _calendarWebfontProfile = { family: '', weight: '', style: '', variationSettings: '' };
    document.documentElement.style.removeProperty('--ldc-calendar-font-family');
    applyCalendarFontInline(_calendarWebfontProfile);
    return;
  }

  if (!style) {
    style = document.createElement('style');
    style.id = WEBFONT_STYLE_ID;
    style.type = 'text/css';
    document.head.appendChild(style);
  }
  if (style.textContent !== css) style.textContent = css;
  _calendarWebfontProfile = extractWebfontPresentation(css);

  if (_calendarWebfontProfile.family) {
    document.documentElement.style.setProperty('--ldc-calendar-font-family', quoteWebfontFamily(_calendarWebfontProfile.family));
  } else {
    document.documentElement.style.removeProperty('--ldc-calendar-font-family');
  }
  applyCalendarFontInline(_calendarWebfontProfile);
}
