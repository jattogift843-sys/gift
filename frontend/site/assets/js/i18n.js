/* Site-wide language translator.
 *
 * Lets a visitor from any country read MT5 Smart Market in their own language.
 * A styled picker is injected into the top navigation (landing) or the topbar
 * (dashboard / admin); on small screens it falls back to a floating button.
 *
 * Translation is done with Google's website translation engine. The chosen
 * language is stored in the `googtrans` cookie + localStorage and applied on
 * every page load, so the choice sticks across the whole site.
 */

const STORE_KEY = 'mt5_lang';
const COOKIE = 'googtrans';

/* Every language Google's website translation supports (A–Z). English is the source language. */
const LANGS = [
  { code: 'af', label: 'Afrikaans', native: 'Afrikaans', flag: '🇿🇦' },
  { code: 'sq', label: 'Albanian', native: 'Shqip', flag: '🇦🇱' },
  { code: 'am', label: 'Amharic', native: 'አማርኛ', flag: '🇪🇹' },
  { code: 'ar', label: 'Arabic', native: 'العربية', flag: '🇸🇦' },
  { code: 'hy', label: 'Armenian', native: 'Հայերեն', flag: '🇦🇲' },
  { code: 'as', label: 'Assamese', native: 'অসমীয়া', flag: '🇮🇳' },
  { code: 'ay', label: 'Aymara', native: 'Aymar aru', flag: '🇧🇴' },
  { code: 'az', label: 'Azerbaijani', native: 'Azərbaycan', flag: '🇦🇿' },
  { code: 'bm', label: 'Bambara', native: 'Bamanankan', flag: '🇲🇱' },
  { code: 'eu', label: 'Basque', native: 'Euskara', flag: '🇪🇸' },
  { code: 'be', label: 'Belarusian', native: 'Беларуская', flag: '🇧🇾' },
  { code: 'bn', label: 'Bengali', native: 'বাংলা', flag: '🇧🇩' },
  { code: 'bho', label: 'Bhojpuri', native: 'भोजपुरी', flag: '🇮🇳' },
  { code: 'bs', label: 'Bosnian', native: 'Bosanski', flag: '🇧🇦' },
  { code: 'bg', label: 'Bulgarian', native: 'Български', flag: '🇧🇬' },
  { code: 'ca', label: 'Catalan', native: 'Català', flag: '🇪🇸' },
  { code: 'ceb', label: 'Cebuano', native: 'Cebuano', flag: '🇵🇭' },
  { code: 'ny', label: 'Chichewa', native: 'Chichewa', flag: '🇲🇼' },
  { code: 'zh-CN', label: 'Chinese (Simplified)', native: '中文 (简体)', flag: '🇨🇳' },
  { code: 'zh-TW', label: 'Chinese (Traditional)', native: '中文 (繁體)', flag: '🇹🇼' },
  { code: 'co', label: 'Corsican', native: 'Corsu', flag: '🇫🇷' },
  { code: 'hr', label: 'Croatian', native: 'Hrvatski', flag: '🇭🇷' },
  { code: 'cs', label: 'Czech', native: 'Čeština', flag: '🇨🇿' },
  { code: 'da', label: 'Danish', native: 'Dansk', flag: '🇩🇰' },
  { code: 'dv', label: 'Dhivehi', native: 'ދިވެހި', flag: '🇲🇻' },
  { code: 'doi', label: 'Dogri', native: 'डोगरी', flag: '🇮🇳' },
  { code: 'nl', label: 'Dutch', native: 'Nederlands', flag: '🇳🇱' },
  { code: 'en', label: 'English', native: 'English', flag: '🇬🇧' },
  { code: 'eo', label: 'Esperanto', native: 'Esperanto', flag: '🌍' },
  { code: 'et', label: 'Estonian', native: 'Eesti', flag: '🇪🇪' },
  { code: 'ee', label: 'Ewe', native: 'Eʋegbe', flag: '🇬🇭' },
  { code: 'fil', label: 'Filipino', native: 'Filipino', flag: '🇵🇭' },
  { code: 'fi', label: 'Finnish', native: 'Suomi', flag: '🇫🇮' },
  { code: 'fr', label: 'French', native: 'Français', flag: '🇫🇷' },
  { code: 'fy', label: 'Frisian', native: 'Frysk', flag: '🇳🇱' },
  { code: 'gl', label: 'Galician', native: 'Galego', flag: '🇪🇸' },
  { code: 'lg', label: 'Ganda (Luganda)', native: 'Luganda', flag: '🇺🇬' },
  { code: 'ka', label: 'Georgian', native: 'ქართული', flag: '🇬🇪' },
  { code: 'de', label: 'German', native: 'Deutsch', flag: '🇩🇪' },
  { code: 'el', label: 'Greek', native: 'Ελληνικά', flag: '🇬🇷' },
  { code: 'gn', label: 'Guarani', native: 'Avañe’ẽ', flag: '🇵🇾' },
  { code: 'gu', label: 'Gujarati', native: 'ગુજરાતી', flag: '🇮🇳' },
  { code: 'ht', label: 'Haitian Creole', native: 'Kreyòl ayisyen', flag: '🇭🇹' },
  { code: 'ha', label: 'Hausa', native: 'Hausa', flag: '🇳🇬' },
  { code: 'haw', label: 'Hawaiian', native: 'ʻŌlelo Hawaiʻi', flag: '🇺🇸' },
  { code: 'iw', label: 'Hebrew', native: 'עברית', flag: '🇮🇱' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी', flag: '🇮🇳' },
  { code: 'hmn', label: 'Hmong', native: 'Hmoob', flag: '🇨🇳' },
  { code: 'hu', label: 'Hungarian', native: 'Magyar', flag: '🇭🇺' },
  { code: 'is', label: 'Icelandic', native: 'Íslenska', flag: '🇮🇸' },
  { code: 'ig', label: 'Igbo', native: 'Igbo', flag: '🇳🇬' },
  { code: 'ilo', label: 'Ilocano', native: 'Ilokano', flag: '🇵🇭' },
  { code: 'id', label: 'Indonesian', native: 'Bahasa Indonesia', flag: '🇮🇩' },
  { code: 'ga', label: 'Irish', native: 'Gaeilge', flag: '🇮🇪' },
  { code: 'it', label: 'Italian', native: 'Italiano', flag: '🇮🇹' },
  { code: 'ja', label: 'Japanese', native: '日本語', flag: '🇯🇵' },
  { code: 'jw', label: 'Javanese', native: 'Basa Jawa', flag: '🇮🇩' },
  { code: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ', flag: '🇮🇳' },
  { code: 'kk', label: 'Kazakh', native: 'Қазақ тілі', flag: '🇰🇿' },
  { code: 'km', label: 'Khmer', native: 'ខ្មែរ', flag: '🇰🇭' },
  { code: 'rw', label: 'Kinyarwanda', native: 'Ikinyarwanda', flag: '🇷🇼' },
  { code: 'gom', label: 'Konkani', native: 'कोंकणी', flag: '🇮🇳' },
  { code: 'ko', label: 'Korean', native: '한국어', flag: '🇰🇷' },
  { code: 'kri', label: 'Krio', native: 'Krio', flag: '🇸🇱' },
  { code: 'ku', label: 'Kurdish (Kurmanji)', native: 'Kurdî', flag: '🇹🇷' },
  { code: 'ckb', label: 'Kurdish (Sorani)', native: 'کوردی', flag: '🇮🇶' },
  { code: 'ky', label: 'Kyrgyz', native: 'Кыргызча', flag: '🇰🇬' },
  { code: 'lo', label: 'Lao', native: 'ລາວ', flag: '🇱🇦' },
  { code: 'la', label: 'Latin', native: 'Latina', flag: '🇻🇦' },
  { code: 'lv', label: 'Latvian', native: 'Latviešu', flag: '🇱🇻' },
  { code: 'ln', label: 'Lingala', native: 'Lingála', flag: '🇨🇩' },
  { code: 'lt', label: 'Lithuanian', native: 'Lietuvių', flag: '🇱🇹' },
  { code: 'lb', label: 'Luxembourgish', native: 'Lëtzebuergesch', flag: '🇱🇺' },
  { code: 'mk', label: 'Macedonian', native: 'Македонски', flag: '🇲🇰' },
  { code: 'mai', label: 'Maithili', native: 'मैथिली', flag: '🇮🇳' },
  { code: 'mg', label: 'Malagasy', native: 'Malagasy', flag: '🇲🇬' },
  { code: 'ms', label: 'Malay', native: 'Bahasa Melayu', flag: '🇲🇾' },
  { code: 'ml', label: 'Malayalam', native: 'മലയാളം', flag: '🇮🇳' },
  { code: 'mt', label: 'Maltese', native: 'Malti', flag: '🇲🇹' },
  { code: 'mi', label: 'Maori', native: 'Te Reo Māori', flag: '🇳🇿' },
  { code: 'mr', label: 'Marathi', native: 'मराठी', flag: '🇮🇳' },
  { code: 'mni-Mtei', label: 'Meiteilon (Manipuri)', native: 'ꯃꯩꯇꯩꯂꯣꯟ', flag: '🇮🇳' },
  { code: 'lus', label: 'Mizo', native: 'Mizo ṭawng', flag: '🇮🇳' },
  { code: 'mn', label: 'Mongolian', native: 'Монгол', flag: '🇲🇳' },
  { code: 'my', label: 'Myanmar (Burmese)', native: 'မြန်မာ', flag: '🇲🇲' },
  { code: 'ne', label: 'Nepali', native: 'नेपाली', flag: '🇳🇵' },
  { code: 'no', label: 'Norwegian', native: 'Norsk', flag: '🇳🇴' },
  { code: 'or', label: 'Odia (Oriya)', native: 'ଓଡ଼ିଆ', flag: '🇮🇳' },
  { code: 'om', label: 'Oromo', native: 'Afaan Oromoo', flag: '🇪🇹' },
  { code: 'ps', label: 'Pashto', native: 'پښتو', flag: '🇦🇫' },
  { code: 'fa', label: 'Persian', native: 'فارسی', flag: '🇮🇷' },
  { code: 'pl', label: 'Polish', native: 'Polski', flag: '🇵🇱' },
  { code: 'pt', label: 'Portuguese', native: 'Português', flag: '🇵🇹' },
  { code: 'pa', label: 'Punjabi', native: 'ਪੰਜਾਬੀ', flag: '🇮🇳' },
  { code: 'qu', label: 'Quechua', native: 'Runasimi', flag: '🇵🇪' },
  { code: 'ro', label: 'Romanian', native: 'Română', flag: '🇷🇴' },
  { code: 'ru', label: 'Russian', native: 'Русский', flag: '🇷🇺' },
  { code: 'sm', label: 'Samoan', native: 'Gagana Samoa', flag: '🇼🇸' },
  { code: 'sa', label: 'Sanskrit', native: 'संस्कृतम्', flag: '🇮🇳' },
  { code: 'gd', label: 'Scots Gaelic', native: 'Gàidhlig', flag: '🏴' },
  { code: 'nso', label: 'Sepedi', native: 'Sepedi', flag: '🇿🇦' },
  { code: 'sr', label: 'Serbian', native: 'Српски', flag: '🇷🇸' },
  { code: 'st', label: 'Sesotho', native: 'Sesotho', flag: '🇱🇸' },
  { code: 'sn', label: 'Shona', native: 'chiShona', flag: '🇿🇼' },
  { code: 'sd', label: 'Sindhi', native: 'سنڌي', flag: '🇵🇰' },
  { code: 'si', label: 'Sinhala', native: 'සිංහල', flag: '🇱🇰' },
  { code: 'sk', label: 'Slovak', native: 'Slovenčina', flag: '🇸🇰' },
  { code: 'sl', label: 'Slovenian', native: 'Slovenščina', flag: '🇸🇮' },
  { code: 'so', label: 'Somali', native: 'Soomaali', flag: '🇸🇴' },
  { code: 'es', label: 'Spanish', native: 'Español', flag: '🇪🇸' },
  { code: 'su', label: 'Sundanese', native: 'Basa Sunda', flag: '🇮🇩' },
  { code: 'sw', label: 'Swahili', native: 'Kiswahili', flag: '🇰🇪' },
  { code: 'sv', label: 'Swedish', native: 'Svenska', flag: '🇸🇪' },
  { code: 'tg', label: 'Tajik', native: 'Тоҷикӣ', flag: '🇹🇯' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்', flag: '🇮🇳' },
  { code: 'tt', label: 'Tatar', native: 'Татарча', flag: '🇷🇺' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు', flag: '🇮🇳' },
  { code: 'th', label: 'Thai', native: 'ไทย', flag: '🇹🇭' },
  { code: 'ti', label: 'Tigrinya', native: 'ትግርኛ', flag: '🇪🇷' },
  { code: 'ts', label: 'Tsonga', native: 'Xitsonga', flag: '🇿🇦' },
  { code: 'tr', label: 'Turkish', native: 'Türkçe', flag: '🇹🇷' },
  { code: 'tk', label: 'Turkmen', native: 'Türkmen', flag: '🇹🇲' },
  { code: 'ak', label: 'Twi (Akan)', native: 'Twi', flag: '🇬🇭' },
  { code: 'uk', label: 'Ukrainian', native: 'Українська', flag: '🇺🇦' },
  { code: 'ur', label: 'Urdu', native: 'اردو', flag: '🇵🇰' },
  { code: 'ug', label: 'Uyghur', native: 'ئۇيغۇرچە', flag: '🇨🇳' },
  { code: 'uz', label: 'Uzbek', native: 'Oʻzbek', flag: '🇺🇿' },
  { code: 'vi', label: 'Vietnamese', native: 'Tiếng Việt', flag: '🇻🇳' },
  { code: 'cy', label: 'Welsh', native: 'Cymraeg', flag: '🏴' },
  { code: 'xh', label: 'Xhosa', native: 'isiXhosa', flag: '🇿🇦' },
  { code: 'yi', label: 'Yiddish', native: 'ייִדיש', flag: '🇮🇱' },
  { code: 'yo', label: 'Yoruba', native: 'Yorùbá', flag: '🇳🇬' },
  { code: 'zu', label: 'Zulu', native: 'isiZulu', flag: '🇿🇦' },
].sort((a, b) => a.label.localeCompare(b.label));
const CODES = LANGS.map((l) => l.code);
const byCode = (c) => LANGS.find((l) => l.code === c) || LANGS[0];

/* ---------- cookie / storage helpers ---------- */
function readCookiePair() {
  const m = document.cookie.match(/(?:^|;\s*)googtrans=([^;]+)/);
  if (!m) return null;
  const parts = decodeURIComponent(m[1]).split('/'); // "/en/es"
  return parts[2] || null;
}
function writeCookie(target) {
  const value = target && target !== 'en' ? `/en/${target}` : '';
  const host = location.hostname;
  // clear then set across every path/domain scope Google might read
  const scopes = ['', `; domain=${host}`, `; domain=.${host}`];
  for (const sc of scopes) {
    document.cookie = `${COOKIE}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${sc}`;
    if (value) document.cookie = `${COOKIE}=${value}; path=/${sc}`;
  }
}
function currentLang() {
  let v = null;
  try { v = localStorage.getItem(STORE_KEY); } catch { /* */ }
  v = v || readCookiePair() || '';
  return CODES.includes(v) ? v : 'en';
}
function guessFromBrowser() {
  const nav = (navigator.languages || [navigator.language || 'en']).map((s) => s.toLowerCase());
  for (const raw of nav) {
    if (/^zh-(tw|hk|mo|hant)/.test(raw)) return 'zh-TW';
    if (raw.startsWith('zh')) return 'zh-CN';
    const ALIAS = { he: 'iw', jv: 'jw', nb: 'no', nn: 'no', tl: 'fil', mni: 'mni-Mtei' };
    const aliased = ALIAS[raw.split('-')[0]];
    if (aliased) return aliased;
    const base = raw.split('-')[0];
    const hit = CODES.find((c) => c.toLowerCase() === raw || c.toLowerCase().split('-')[0] === base);
    if (hit) return hit;
  }
  return 'en';
}

/* ---------- Google engine ---------- */
let engineLoaded = false;
function loadEngine() {
  if (engineLoaded) return;
  engineLoaded = true;

  const holder = document.createElement('div');
  holder.id = 'goog-te-hidden';
  holder.setAttribute('translate', 'no');
  document.body.appendChild(holder);

  window.googleTranslateElementInit = function () {
    try {
      // eslint-disable-next-line no-new, no-undef
      new google.translate.TranslateElement(
        { pageLanguage: 'en', includedLanguages: CODES.join(','), autoDisplay: false },
        'goog-te-hidden',
      );
    } catch { /* */ }
  };
  const s = document.createElement('script');
  s.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
  s.async = true;
  document.head.appendChild(s);
}

function applyLanguage(code, { reload = true } = {}) {
  try { localStorage.setItem(STORE_KEY, code); } catch { /* */ }
  writeCookie(code);
  if (reload) { location.reload(); return; }
  loadEngine();
}

/* ---------- styling (banner suppression + picker) ---------- */
function injectStyles() {
  if (document.getElementById('mt5-i18n-style')) return;
  const css = `
    /* hide everything Google injects except the translation itself */
    .goog-te-banner-frame, .goog-te-gadget-icon, .goog-tooltip, .goog-tooltip *,
    #goog-gt-tt, .goog-te-balloon-frame, .skiptranslate iframe { display: none !important; }
    .goog-text-highlight { background: none !important; box-shadow: none !important; }
    body { top: 0 !important; position: static !important; }
    #goog-te-hidden { display: none !important; }
    font[style] { background: transparent !important; box-shadow: none !important; }

    .mt5-lang { position: relative; font-size: 13px; z-index: 60; }
    .mt5-lang__btn {
      display: inline-flex; align-items: center; gap: 7px; cursor: pointer;
      padding: 7px 11px; border-radius: 999px; line-height: 1;
      background: var(--panel, rgba(17,24,39,.72));
      border: 1px solid var(--border-strong, rgba(148,163,184,.28));
      color: var(--text, #e8edf6); font: inherit; white-space: nowrap;
    }
    .mt5-lang__btn:hover { border-color: var(--brand, #00e0a4); }
    .mt5-lang__btn .flag { font-size: 15px; }
    .mt5-lang__btn .caret { opacity: .6; font-size: 10px; }
    .mt5-lang__menu {
      position: absolute; right: 0; margin-top: 8px; width: 248px; max-height: 60vh;
      overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; padding: 6px; border-radius: 14px;
      background: var(--panel-solid, #0e1524);
      border: 1px solid var(--border-strong, rgba(148,163,184,.28));
      box-shadow: 0 24px 60px -18px rgba(0,0,0,.7);
    }
    .mt5-lang__menu[hidden] { display: none; }
    .mt5-lang__search {
      position: sticky; top: 0; z-index: 1;
      width: 100%; box-sizing: border-box; margin-bottom: 6px; padding: 8px 10px;
      border-radius: 9px; border: 1px solid var(--border, rgba(148,163,184,.14));
      background: var(--bg-1, #0a0f1c); color: var(--text, #e8edf6); font: inherit;
    }
    .mt5-lang__opt {
      display: flex; align-items: center; gap: 9px; width: 100%; text-align: left;
      padding: 8px 10px; border-radius: 9px; border: 0; cursor: pointer;
      background: transparent; color: var(--text, #e8edf6); font: inherit;
    }
    .mt5-lang__opt:hover { background: var(--bg-2, #111827); }
    .mt5-lang__opt.is-active { background: rgba(0,224,164,.14); color: var(--brand, #00e0a4); }
    .mt5-lang__opt .native { opacity: .6; margin-left: auto; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 48%; }
    .mt5-lang__opt > span:nth-child(2) { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .mt5-lang--float {
      position: fixed; right: 16px; bottom: 16px;
    }
    .mt5-lang--float .mt5-lang__menu { bottom: calc(100% + 8px); margin: 0; }
    @media (max-width: 760px) {
      .mt5-lang__btn .lbl { display: none !important; }
      .mt5-lang__btn { padding: 7px 9px; gap: 4px; }
      .mt5-lang__menu { width: 220px; right: -10px; }
    }
  `;
  const el = document.createElement('style');
  el.id = 'mt5-i18n-style';
  el.textContent = css;
  document.head.appendChild(el);
}

/* ---------- picker widget ---------- */
function buildPicker() {
  const cur = byCode(currentLang());
  const wrap = document.createElement('div');
  wrap.className = 'mt5-lang notranslate';
  wrap.setAttribute('translate', 'no');
  wrap.innerHTML = `
    <button type="button" class="mt5-lang__btn" aria-haspopup="listbox" aria-expanded="false" title="Choose language">
      <span class="flag">${cur.flag}</span><span class="lbl">${cur.code === 'en' ? 'Language' : cur.native}</span><span class="caret">▼</span>
    </button>
    <div class="mt5-lang__menu" hidden role="listbox">
      <input type="text" class="mt5-lang__search notranslate" placeholder="Search language…" aria-label="Search language" />
      <div class="mt5-lang__list"></div>
    </div>`;

  const btn = wrap.querySelector('.mt5-lang__btn');
  const menu = wrap.querySelector('.mt5-lang__menu');
  const list = wrap.querySelector('.mt5-lang__list');
  const search = wrap.querySelector('.mt5-lang__search');

  const render = (q = '') => {
    const term = q.trim().toLowerCase();
    const active = currentLang();
    list.innerHTML = LANGS
      .filter((l) => !term
        || l.label.toLowerCase().includes(term)
        || l.native.toLowerCase().includes(term)
        || l.code.toLowerCase().includes(term))
      .map((l) => `
        <button type="button" class="mt5-lang__opt ${l.code === active ? 'is-active' : ''}" data-code="${l.code}" role="option">
          <span class="flag">${l.flag}</span><span>${l.label}</span><span class="native">${l.native}</span>
        </button>`)
      .join('') || '<div class="mt5-lang__opt" style="opacity:.5">No match</div>';
  };
  render();

  const close = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  const open = () => {
    menu.hidden = false; btn.setAttribute('aria-expanded', 'true');
    search.value = ''; render(); search.focus();
  };
  btn.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden ? open() : close(); });
  search.addEventListener('input', () => render(search.value));
  search.addEventListener('click', (e) => e.stopPropagation());
  list.addEventListener('click', (e) => {
    const opt = e.target.closest('[data-code]');
    if (!opt) return;
    close();
    applyLanguage(opt.dataset.code);
  });
  document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  return wrap;
}

function mountPicker() {
  const picker = buildPicker();

  // landing page — into the top nav
  const navLinks = document.querySelector('.nav .nav-links');
  if (navLinks) {
    const signIn = navLinks.querySelector('a[href="/login"], a[href="/register"]');
    navLinks.insertBefore(picker, signIn || null);
    return;
  }
  // dashboard / admin — pinned to the right edge of the sticky topbar
  const topbar = document.querySelector('.topbar');
  if (topbar) {
    picker.style.flex = '0 0 auto';
    topbar.appendChild(picker);
    return;
  }
  // login / register / anything else — floating button
  picker.classList.add('mt5-lang--float');
  document.body.appendChild(picker);
}

/* ---------- boot ---------- */
function boot() {
  injectStyles();

  // keep the company name untranslated wherever it appears as branding
  document.querySelectorAll('.brand, [data-no-translate]').forEach((el) => {
    el.classList.add('notranslate');
    el.setAttribute('translate', 'no');
  });

  // first-ever visit: adopt the browser's language if we support it.
  // Only do the auto-switch when we can actually persist the choice, so a
  // reload can never loop back into this branch.
  let stored = null;
  let canPersist = false;
  try {
    stored = localStorage.getItem(STORE_KEY);
    localStorage.setItem('mt5_lang_test', '1');
    localStorage.removeItem('mt5_lang_test');
    canPersist = true;
  } catch { /* storage blocked */ }
  if (canPersist && !stored && !readCookiePair()) {
    const guess = guessFromBrowser();
    if (guess !== 'en') { applyLanguage(guess); return; } // reloads once, translated
    try { localStorage.setItem(STORE_KEY, 'en'); } catch { /* */ }
  }

  // make sure the cookie matches the stored choice, then load the engine
  const lang = currentLang();
  if (lang !== 'en') { writeCookie(lang); loadEngine(); }

  mountPicker();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
