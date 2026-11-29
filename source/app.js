/*
 * Fridge PWA — application logic (readable source).
 * Serves the main page, /help/ and /settings/. Minified into /docs by the build.
 */
(function () {
  'use strict';

  var DAY = 86400000;
  var DB_NAME = 'fridge-pwa';
  var STORE = 'items';

  // SI units only. The kg factor drives the price/kg sort; litres and counts
  // are normalised at 1 L = 1 kg / 1 pcs = 1 kg so they share one scale.
  var UNITS = {
    kg: { label: 'kg', kg: 1 },
    g: { label: 'g', kg: 0.001 },
    mg: { label: 'mg', kg: 0.000001 },
    l: { label: 'L', kg: 1 },
    ml: { label: 'mL', kg: 0.001 },
    pcs: { label: 'pcs', kg: 1 }
  };

  var CURRENCIES = [
    ['USD', '$'], ['EUR', '€'], ['GBP', '£'], ['JPY', '¥'], ['CNY', '¥'],
    ['CAD', '$'], ['AUD', '$'], ['CHF', 'CHF'], ['SEK', 'kr'], ['NOK', 'kr'],
    ['DKK', 'kr'], ['PLN', 'zł'], ['INR', '₹'], ['BRL', 'R$'], ['MXN', '$'],
    ['ZAR', 'R'], ['KRW', '₩'], ['SGD', '$'], ['NZD', '$']
  ];

  var LOCATIONS = ['fridge', 'freezer', 'pantry', 'other'];
  var MAX_SHOTS = 8;

  var $ = function (selector) { return document.querySelector(selector); };
  var el = {
    form: $('#itemForm'),
    name: $('#name'),
    qty: $('#qty'),
    unit: $('#unit'),
    price: $('#price'),
    currency: $('#currency'),
    added: $('#added'),
    expires: $('#expires'),
    submit: $('#submitBtn'),
    cancel: $('#cancelBtn'),
    error: $('#formError'),
    search: $('#search'),
    sort: $('#sort'),
    dateBtn: $('#dateFormatBtn'),
    filters: $('#filters'),
    stats: $('#stats'),
    list: $('#list'),
    alerts: $('#alertsBtn'),
    profileField: $('#profileField'),
    profileSelect: $('#profileSelect'),
    addShot: $('#addShot'),
    shotInput: $('#shotInput'),
    shotPreviews: $('#shotPreviews'),
    lightbox: $('#lightbox'),
    lightboxImg: $('#lightboxImg'),
    lightboxClose: $('#lightboxClose'),
    outModal: $('#outModal'),
    outSave: $('#outSave'),
    outClose: $('#outClose'),
    wastedToggle: $('#wastedToggle'),
    themeGroup: $('#themeGroup'),
    languageGroup: $('#languageGroup'),
    profileList: $('#profileList'),
    newProfile: $('#newProfile'),
    addProfile: $('#addProfile'),
    exportBtn: $('#exportBtn'),
    importBtn: $('#importBtn'),
    importFile: $('#importFile'),
    shareBtn: $('#shareBtn'),
    buyForm: $('#buyForm'),
    buyName: $('#buyName'),
    buyQty: $('#buyQty'),
    buyError: $('#buyError'),
    buyList: $('#buyList'),
    buyProgress: $('#buyProgress'),
    buyProgressBar: $('#buyProgressBar'),
    buyCapture: $('#buyCapture'),
    defaultCurrency: $('#defaultCurrency'),
    cameraModal: $('#cameraModal'),
    cameraVideo: $('#cameraVideo'),
    cameraCanvas: $('#cameraCanvas'),
    cameraCapture: $('#cameraCapture'),
    cameraClose: $('#cameraClose'),
    chooseShot: $('#chooseShot'),
    groupToggle: $('#groupToggle'),
    groupMembers: $('#groupMembers'),
    memberPreviews: $('#memberPreviews'),
    memberName: $('#memberName'),
    memberQty: $('#memberQty'),
    memberUnit: $('#memberUnit'),
    memberPrice: $('#memberPrice'),
    addMember: $('#addMember'),
    memberModal: $('#memberModal'),
    modalMemberName: $('#modalMemberName'),
    modalMemberQty: $('#modalMemberQty'),
    modalMemberUnit: $('#modalMemberUnit'),
    modalMemberPrice: $('#modalMemberPrice'),
    modalMemberAdd: $('#modalMemberAdd'),
    modalMemberClose: $('#modalMemberClose')
  };

  var state = {
    items: [],
    filter: 'all',
    search: '',
    sort: 'ppu-asc',
    editingId: null,
    dateFormat: 'iso',
    theme: 'system',
    language: 'en',
    currency: 'USD',
    cameraMode: null,
    cameraStream: null,
    profiles: [],
    activeProfile: 'default',
    pendingShots: [],
    pendingMembers: [],
    memberGroupId: null,
    outItemId: null,
    captureId: null,
    lastCheck: 0
  };

  /* ---------- translation ---------- */

  function tr(lang, key, vars) {
    var bundle = globalThis.FRIDGE_I18N || {};
    var dict = bundle[lang] || bundle.en || {};
    var text = dict[key] != null ? dict[key] : ((bundle.en && bundle.en[key]) || key);
    if (vars) {
      Object.keys(vars).forEach(function (name) {
        text = String(text).split('{' + name + '}').join(String(vars[name]));
      });
    }
    return text;
  }

  function t(key, vars) {
    return tr(state.language, key, vars);
  }

  function applyLanguage() {
    document.documentElement.lang = state.language === 'zh' ? 'zh-CN' : 'en';
    document.querySelectorAll('[data-i18n]').forEach(function (node) {
      node.textContent = t(node.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(function (node) {
      node.setAttribute('placeholder', t(node.getAttribute('data-i18n-placeholder')));
    });
    document.querySelectorAll('[data-i18n-title]').forEach(function (node) {
      node.setAttribute('title', t(node.getAttribute('data-i18n-title')));
    });
    if (el.submit) el.submit.textContent = state.editingId ? t('saveChanges') : t('addItem');
    if (el.alerts && typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
      el.alerts.textContent = t('enableAlerts');
    }
  }

  function applyTheme() {
    document.documentElement.dataset.theme = state.theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', state.theme === 'dark' ? '#122326' : '#0e8f8a');
  }

  /* ---------- settings storage ---------- */

  function loadLocalSettings() {
    try {
      var settings = JSON.parse(localStorage.getItem('fridge.settings') || '{}');
      state.theme = settings.theme === 'light' || settings.theme === 'dark' ? settings.theme : 'system';
      state.language = settings.language === 'zh' ? 'zh' : 'en';
      state.activeProfile = settings.activeProfile || 'default';
      if (CURRENCIES.some(function (entry) { return entry[0] === settings.currency; })) {
        state.currency = settings.currency;
      }
    } catch (e) { /* defaults */ }

    state.dateFormat = localStorage.getItem('fridge.dateFormat') === 'unix' ? 'unix' : 'iso';

    try {
      var profiles = JSON.parse(localStorage.getItem('fridge.profiles') || 'null');
      state.profiles = Array.isArray(profiles) && profiles.length
        ? profiles
        : [{ id: 'default', name: t('fridge') }];
    } catch (e) {
      state.profiles = [{ id: 'default', name: t('fridge') }];
    }
    if (!state.profiles.some(function (p) { return p.id === state.activeProfile; })) {
      state.activeProfile = state.profiles[0].id;
    }
  }

  function saveLocalSettings() {
    localStorage.setItem('fridge.settings', JSON.stringify({
      theme: state.theme,
      language: state.language,
      activeProfile: state.activeProfile,
      currency: state.currency
    }));
    localStorage.setItem('fridge.profiles', JSON.stringify(state.profiles));
    localStorage.setItem('fridge.dateFormat', state.dateFormat);
  }

  /* ---------- helpers ---------- */

  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ISO 8601 strings or Unix timestamps (seconds or milliseconds) -> milliseconds.
  function parseDate(raw) {
    var value = String(raw == null ? '' : raw).trim();
    if (!value) return null;
    if (/^-?\d+$/.test(value)) {
      var number = Number(value);
      if (!Number.isFinite(number)) return null;
      if (Math.abs(number) <= 1e11) number *= 1000;
      return Number.isFinite(number) ? number : null;
    }
    var parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }

  function formatDate(ms) {
    return state.dateFormat === 'unix'
      ? String(Math.floor(ms / 1000))
      : new Date(ms).toISOString();
  }

  function money(amount, code) {
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: code }).format(amount);
    } catch (e) {
      return amount.toFixed(2) + ' ' + code;
    }
  }

  function sumValues(items) {
    var totals = {};
    items.forEach(function (item) {
      var code = item.currency || 'USD';
      totals[code] = (totals[code] || 0) + itemValue(item);
    });
    var codes = Object.keys(totals);
    if (!codes.length) return money(0, state.currency);
    return codes.map(function (code) { return money(totals[code], code); }).join(' · ');
  }

  function unitOptions() {
    return Object.keys(UNITS).map(function (code) {
      return '<option value="' + code + '">' + UNITS[code].label + '</option>';
    }).join('');
  }

  function itemValue(item) {
    if (!item.isGroup) return Number(item.price || 0);
    var explicit = (item.children || []).reduce(function (sum, child) {
      return sum + (child.price != null && child.price !== '' ? Number(child.price) : 0);
    }, 0);
    return Number(item.price) || explicit;
  }

  function childKg(child) {
    var unit = UNITS[child.unit] || UNITS.pcs;
    return Number(child.qty || 0) * unit.kg;
  }

  function childPrice(item, child) {
    if (child.price != null && child.price !== '') {
      return { text: money(Number(child.price), item.currency), estimate: false };
    }
    var children = item.children || [];
    var total = children.reduce(function (sum, member) { return sum + childKg(member); }, 0);
    if (!(total > 0) || !(Number(item.price) > 0)) return { text: t('priceUnknown'), estimate: false };
    return { text: money(Number(item.price) * childKg(child) / total, item.currency), estimate: true };
  }

  function pricePerKg(item) {
    var unit = UNITS[item.unit] || UNITS.pcs;
    var kg = Number(item.qty) * unit.kg;
    return kg > 0 ? Number(item.price) / kg : Infinity;
  }

  function expiryInfo(expiresAt) {
    var diff = expiresAt - Date.now();
    if (diff <= 0) {
      var ago = Math.floor(-diff / DAY);
      return {
        text: ago === 0 ? t('expiredToday') : t('expiredDays', { n: ago }),
        cls: 'exp--danger',
        expired: true
      };
    }
    var days = Math.ceil(diff / DAY);
    if (days <= 1) {
      return {
        text: days === 1 ? t('expiresTomorrow') : t('expiresTodayShort'),
        cls: 'exp--warn',
        expired: false
      };
    }
    return { text: t('expiresInDays', { n: days }), cls: days <= 3 ? 'exp--warn' : '', expired: false };
  }

  function locationLabel(loc) {
    return t(LOCATIONS.indexOf(loc) >= 0 ? loc : 'other');
  }

  function safeName(value) {
    return String(value).replace(/[^a-z0-9_-]+/gi, '-').replace(/^-|-$/g, '').slice(0, 60) || 'item';
  }

  function appRoot() {
    var meta = document.querySelector('meta[name="app-root"]');
    return new URL(meta ? meta.getAttribute('content') : './', document.baseURI).href;
  }

  function asset(name) {
    return new URL(name, appRoot()).href;
  }

  function toast(message) {
    var node = document.createElement('div');
    node.className = 'toast';
    node.textContent = message;
    document.body.appendChild(node);
    setTimeout(function () { node.remove(); }, 3200);
  }

  /* ---------- IndexedDB ---------- */

  var dbPromise;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!('indexedDB' in window)) return reject(new Error('IndexedDB unavailable'));
      var request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = function () {
        var db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error); };
      request.onblocked = function () { reject(new Error('Database blocked')); };
    });
    return dbPromise;
  }

  function withStore(mode, action) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var transaction = db.transaction(STORE, mode);
        var store = transaction.objectStore(STORE);
        var request;
        try {
          request = action(store);
        } catch (err) {
          try { transaction.abort(); } catch (e) { /* noop */ }
          return reject(err);
        }
        transaction.oncomplete = function () {
          resolve(request && typeof request.result !== 'undefined' ? request.result : request);
        };
        transaction.onerror = function () { reject(transaction.error); };
        transaction.onabort = function () { reject(transaction.error || new Error('Aborted')); };
      });
    });
  }

  function getAll() {
    return withStore('readonly', function (store) { return store.getAll(); });
  }

  function putItem(item) {
    return withStore('readwrite', function (store) { return store.put(item); });
  }

  function deleteItem(id) {
    return withStore('readwrite', function (store) { return store.delete(id); });
  }

  function clearItems() {
    return withStore('readwrite', function (store) { return store.clear(); });
  }

  /* ---------- rendering ---------- */

  function visibleItems() {
    return state.items.filter(function (item) {
      return item.kind !== 'buy' && (item.profileId || 'default') === state.activeProfile;
    });
  }

  function buyItems() {
    return state.items.filter(function (item) {
      return item.kind === 'buy' && (item.profileId || 'default') === state.activeProfile;
    });
  }

  function comparators() {
    return {
      'ppu-asc': function (a, b) { return pricePerKg(a) - pricePerKg(b); },
      'ppu-desc': function (a, b) { return pricePerKg(b) - pricePerKg(a); },
      'expiry': function (a, b) { return a.expiresAt - b.expiresAt; },
      'name': function (a, b) { return a.name.localeCompare(b.name); },
      'newest': function (a, b) { return b.addedAt - a.addedAt; }
    };
  }

  function renderStats(items) {
    if (!el.stats) return;
    var stored = items.filter(function (item) { return !item.takenOut; });
    var off = items.length - stored.length;
    var wasted = items.filter(function (item) { return !!item.wasted; });
    var now = Date.now();
    var soon = stored.filter(function (item) {
      return item.expiresAt > now && item.expiresAt - now <= 3 * DAY;
    }).length;
    var expired = stored.filter(function (item) { return item.expiresAt <= now; }).length;

    function stat(value, label, cls) {
      return '<div class="stat' + (cls ? ' ' + cls : '') + '"><span class="stat__n">' + esc(value) +
        '</span><span class="stat__l">' + esc(label) + '</span></div>';
    }

    el.stats.innerHTML =
      stat(String(stored.length), t('statItems')) +
      stat(sumValues(stored), t('currentValue'), 'stat--value') +
      stat(sumValues(items), t('accumulatedValue'), 'stat--value') +
      stat(String(soon), t('statSoon'), 'stat--warn') +
      stat(String(expired), t('statExpired'), 'stat--danger') +
      stat(String(off), t('statOut'), 'stat--danger') +
      stat(String(wasted.length), t('statWasted'), 'stat--danger') +
      stat(sumValues(wasted), t('wastedValue'), 'stat--danger stat--value');
  }

  function itemHTML(item) {
    var unit = UNITS[item.unit] || UNITS.pcs;
    var exp = expiryInfo(item.expiresAt);
    var ppu = pricePerKg(item);
    var shots = item.screenshots || [];
    var id = esc(item.id);
    var name = esc(item.name);
    var loc = LOCATIONS.indexOf(item.location) >= 0 ? item.location : 'other';
    var ppuText = Number.isFinite(ppu) ? money(ppu, item.currency) + '/kg' : '—';

    var shotsHTML = shots.length
      ? '<div class="item__shots">' + shots.map(function (src, index) {
          return '<img src="' + esc(src) + '" alt="" data-shot="' + id + '" data-index="' + index + '">';
        }).join('') + '</div>'
      : '';
    var out = !!item.takenOut;
    var groupBadge = item.isGroup ? '<span class="tag tag--group">' + esc(t('group')) + '</span>' : '';
    var badge = (out
      ? '<span class="tag out-badge">' + esc(t('takenOut')) + '</span>' +
        (item.wasted ? '<span class="tag out-badge">' + esc(t('wasted')) + '</span>' : '')
      : '<span class="tag tag--' + loc + '">' + esc(locationLabel(loc)) + '</span>') + groupBadge;
    var note = out ? '<p class="out-note">' + esc(t('outNotice')) + '</p>' : '';
    var outButton = out
      ? ''
      : '<button class="icon-btn" type="button" data-act="out" data-id="' + id + '" aria-label="' + esc(t('takeOut')) + '" title="' + esc(t('takeOut')) + '">⇥</button>';
    var memberButton = item.isGroup
      ? '<button class="icon-btn" type="button" data-act="member" data-id="' + id + '" aria-label="' + esc(t('addMember')) + '" title="' + esc(t('addMember')) + '">＋</button>'
      : '';
    var deleteLabel = t('deleteLabel');

    var membersHTML = '';
    if (item.isGroup && (item.children || []).length) {
      membersHTML = '<div class="group-members">' + item.children.map(function (child) {
        var price = childPrice(item, child);
        return '<div class="group-member">' +
          '<span class="group-member__name">' + esc(child.name) + '</span>' +
          '<span class="tag">' + esc(child.qty) + ' ' + (UNITS[child.unit] || UNITS.pcs).label + '</span>' +
          '<span class="group-member__price">' + (price.estimate ? '≈ ' : '') + esc(price.text) + '</span>' +
          '</div>';
      }).join('') + '</div>';
    }

    return '<article class="item' + (exp.expired ? ' item--expired' : '') + (out ? ' item--out' : '') + '" data-id="' + id + '">' +
      '<div class="item__top">' +
        '<div><h3 class="item__name">' + name + '</h3>' +
          '<div class="tags">' + badge +
            '<span class="tag">' + esc(item.qty) + ' ' + unit.label + '</span>' +
          '</div>' + note +
        '</div>' +
        '<div class="item__price"><strong>' + money(itemValue(item), item.currency) + '</strong>' +
          '<span title="Normalised to kilograms for sorting">' + esc(ppuText) + '</span>' +
        '</div>' +
      '</div>' +
      shotsHTML +
      membersHTML +
      '<div class="item__foot">' +
        '<span class="exp ' + exp.cls + '">' + esc(exp.text) + '</span>' +
        '<span class="muted">' + esc(t('addedPrefix')) + esc(formatDate(item.addedAt)) + '</span>' +
        '<span class="item__actions">' +
          '<button class="icon-btn" type="button" data-act="edit" data-id="' + id + '" aria-label="' + esc(t('editLabel')) + '" title="' + esc(t('editLabel')) + '">✎</button>' +
          '<button class="icon-btn" type="button" data-act="share" data-id="' + id + '" aria-label="' + esc(t('shareLabel')) + '" title="' + esc(t('shareLabel')) + '">↗</button>' +
          outButton +
          memberButton +
          '<button class="icon-btn icon-btn--danger" type="button" data-act="del" data-id="' + id + '" aria-label="' + esc(deleteLabel) + '" title="' + esc(deleteLabel) + '">✕</button>' +
        '</span>' +
      '</div>' +
    '</article>';
  }

  function render() {
    if (!el.list) return;
    var query = state.search.trim().toLowerCase();
    var items = visibleItems().filter(function (item) {
      var isOut = !!item.takenOut;
      var matchesFilter = state.filter === 'out'
        ? isOut
        : !isOut && (state.filter === 'all' || item.location === state.filter);
      return matchesFilter && (!query || String(item.name).toLowerCase().indexOf(query) !== -1);
    });
    items.sort(comparators()[state.sort] || comparators()['ppu-asc']);
    renderStats(visibleItems());

    if (!items.length) {
      el.list.innerHTML = '<div class="empty"><strong>' + esc(t('emptyTitle')) + '</strong>' +
        (state.items.length ? esc(t('emptyFiltered')) : esc(t('emptyStorage'))) + '</div>';
      return;
    }
    el.list.innerHTML = items.map(itemHTML).join('');
  }

  async function load() {
    var all;
    try {
      all = await getAll();
    } catch (err) {
      state.items = [];
      if (el.list) {
        el.list.innerHTML = '<div class="empty"><strong>' + esc(t('errStorage')) + '</strong>' + esc(t('errStorageText')) + '</div>';
      }
      renderStats([]);
      return;
    }
    all.forEach(function (item) {
      if (!item.profileId || !Array.isArray(item.screenshots)) {
        item.profileId = item.profileId || 'default';
        item.screenshots = item.screenshots || [];
        putItem(item).catch(function () { /* ignore */ });
      }
    });
    state.items = all;
    render();
    renderBuy();
  }

  /* ---------- screenshots ---------- */

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var image = new Image();
      image.onload = function () {
        var max = 1280;
        var scale = Math.min(1, max / Math.max(image.width, image.height));
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        var data = canvas.toDataURL('image/webp', 0.8);
        resolve(data.indexOf('data:image/webp') === 0 ? data : canvas.toDataURL('image/jpeg', 0.8));
      };
      image.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('image'));
      };
      image.src = url;
    });
  }

  function renderShotPreviews() {
    if (!el.shotPreviews) return;
    el.shotPreviews.innerHTML = state.pendingShots.map(function (src, index) {
      return '<span class="shot"><img src="' + esc(src) + '" alt="" data-preview="' + index + '">' +
        '<button type="button" data-remove-shot="' + index + '" aria-label="' + esc(t('removeShot')) + '">✕</button></span>';
    }).join('');
  }

  function renderMemberPreviews() {
    if (!el.memberPreviews) return;
    el.memberPreviews.innerHTML = state.pendingMembers.map(function (child, index) {
      return '<span class="member-row"><span class="member-row__name">' + esc(child.name) + '</span>' +
        '<span class="tag">' + esc(child.qty) + ' ' + (UNITS[child.unit] || UNITS.pcs).label + '</span>' +
        (child.price != null && child.price !== ''
          ? '<span class="group-member__price">' + esc(money(Number(child.price), state.currency)) + '</span>'
          : '') +
        '<button class="icon-btn" type="button" data-remove-member="' + index + '" aria-label="' + esc(t('removeMember')) + '">✕</button>' +
        '</span>';
    }).join('');
  }

  function addPendingMember(name, qty, unit, price) {
    if (!name || !(qty > 0)) return false;
    state.pendingMembers.push({
      id: 'm' + Date.now() + Math.random().toString(36).slice(2, 6),
      name: name,
      qty: qty,
      unit: unit,
      price: price === '' || price == null ? null : Number(price)
    });
    renderMemberPreviews();
    return true;
  }

  async function addShots(files) {
    for (var i = 0; i < files.length; i++) {
      if (state.pendingShots.length >= MAX_SHOTS) break;
      try {
        state.pendingShots.push(await compressImage(files[i]));
      } catch (e) {
        toast(t('errImage'));
      }
    }
    renderShotPreviews();
  }

  /* ---------- camera capture ---------- */

  function stopCamera() {
    if (state.cameraStream) {
      state.cameraStream.getTracks().forEach(function (track) { track.stop(); });
      state.cameraStream = null;
    }
    if (el.cameraVideo) el.cameraVideo.srcObject = null;
  }

  function closeCamera() {
    if (!el.cameraModal) return;
    stopCamera();
    el.cameraModal.classList.add('is-hidden');
    state.cameraMode = null;
    state.captureId = null;
  }

  async function openCamera(mode, id) {
    if (!el.cameraModal) return;
    state.cameraMode = mode;
    state.captureId = id || null;
    el.cameraModal.classList.remove('is-hidden');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast(t('cameraUnavailable'));
      return;
    }
    try {
      var stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      if (state.cameraMode === null) {
        stream.getTracks().forEach(function (track) { track.stop(); });
        return;
      }
      state.cameraStream = stream;
      el.cameraVideo.srcObject = stream;
      try { await el.cameraVideo.play(); } catch (e) { /* autoplay may be blocked */ }
    } catch (e) {
      toast(t('cameraUnavailable'));
    }
  }

  async function capturePhoto() {
    if (!el.cameraVideo || !el.cameraCanvas) return;
    var video = el.cameraVideo;
    if (!video.videoWidth || !video.videoHeight) {
      toast(t('cameraUnavailable'));
      return;
    }
    var max = 1280;
    var scale = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight));
    var canvas = el.cameraCanvas;
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    var data = canvas.toDataURL('image/webp', 0.8);
    if (data.indexOf('data:image/webp') !== 0) data = canvas.toDataURL('image/jpeg', 0.8);

    var mode = state.cameraMode;
    var id = state.captureId;
    closeCamera();

    if (mode === 'item') {
      if (state.pendingShots.length < MAX_SHOTS) state.pendingShots.push(data);
      renderShotPreviews();
      return;
    }
    if (mode === 'buy' && id) {
      var item = state.items.find(function (entry) { return entry.id === id; });
      if (!item) return;
      item.shot = data;
      item.checked = true;
      item.checkedAt = Date.now();
      try {
        await putItem(item);
        await load();
        toast(t('photoSaved'));
      } catch (e) {
        toast(t('errSave'));
      }
    }
  }

  function initCamera() {
    if (!el.cameraModal) return;
    el.cameraCapture.addEventListener('click', capturePhoto);
    el.cameraClose.addEventListener('click', closeCamera);
    el.cameraModal.addEventListener('click', function (event) {
      if (event.target === el.cameraModal) closeCamera();
    });
  }

  /* ---------- lightbox ---------- */

  function openLightbox(src) {
    if (!el.lightbox) return;
    el.lightboxImg.src = src;
    el.lightbox.classList.remove('is-hidden');
  }

  function closeLightbox() {
    if (!el.lightbox) return;
    el.lightbox.classList.add('is-hidden');
    el.lightboxImg.removeAttribute('src');
  }

  function closeOutModal() {
    if (!el.outModal) return;
    el.outModal.classList.add('is-hidden');
    state.outItemId = null;
  }

  function openOutModal(id) {
    if (!el.outModal) return;
    state.outItemId = id;
    var item = state.items.find(function (entry) { return entry.id === id; });
    if (el.wastedToggle && item) el.wastedToggle.checked = !!item.wasted;
    el.outModal.classList.remove('is-hidden');
  }

  async function takeOut(id) {
    var item = state.items.find(function (entry) { return entry.id === id; });
    if (!item || item.takenOut) return;
    item.takenOut = true;
    item.takenOutAt = Date.now();
    item.wasted = true;
    try {
      await putItem(item);
    } catch (e) {
      return;
    }
    await load();
    openOutModal(id);
  }

  function initLightbox() {
    if (!el.lightbox) return;
    el.lightboxClose.addEventListener('click', closeLightbox);
    el.lightbox.addEventListener('click', function (event) {
      if (event.target === el.lightbox) closeLightbox();
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        closeLightbox();
        closeOutModal();
        closeCamera();
        if (el.memberModal) {
          el.memberModal.classList.add('is-hidden');
          state.memberGroupId = null;
        }
      }
    });
    if (el.outModal) {
      el.outClose.addEventListener('click', closeOutModal);
      el.outSave.addEventListener('click', async function () {
        var id = state.outItemId;
        var wasted = el.wastedToggle ? !!el.wastedToggle.checked : true;
        closeOutModal();
        if (!id) return;
        var item = state.items.find(function (entry) { return entry.id === id; });
        if (!item) return;
        item.wasted = wasted;
        try {
          await putItem(item);
          await load();
          toast(t('wasteSaved'));
        } catch (e) { /* ignore */ }
      });
      el.outModal.addEventListener('click', function (event) {
        if (event.target === el.outModal) closeOutModal();
      });
    }
  }

  /* ---------- main page ---------- */

  function fail(message) {
    el.error.textContent = message;
    return false;
  }

  function resetForm() {
    if (!el.form) return;
    el.form.reset();
    var now = Date.now();
    el.added.value = formatDate(now);
    el.expires.value = formatDate(now + 7 * DAY);
    el.currency.value = state.currency;
    el.error.textContent = '';
    state.editingId = null;
    state.pendingShots = [];
    state.pendingMembers = [];
    renderShotPreviews();
    renderMemberPreviews();
    if (el.groupToggle) el.groupToggle.checked = false;
    if (el.groupMembers) el.groupMembers.classList.add('is-hidden');
    el.submit.textContent = t('addItem');
    el.cancel.classList.add('is-hidden');
    renderProfileSelect();
  }

  function startEdit(id) {
    var item = state.items.find(function (entry) { return entry.id === id; });
    if (!item) return;
    state.editingId = item.id;
    el.name.value = item.name;
    el.qty.value = item.qty;
    el.unit.value = item.unit;
    el.price.value = item.price;
    el.currency.value = item.currency;
    el.added.value = formatDate(item.addedAt);
    el.expires.value = formatDate(item.expiresAt);
    el.profileSelect.value = item.profileId || 'default';
    var radio = el.form.querySelector('input[name="location"][value="' + item.location + '"]');
    if (radio) radio.checked = true;
    state.pendingShots = (item.screenshots || []).slice();
    state.pendingMembers = (item.children || []).slice();
    renderShotPreviews();
    renderMemberPreviews();
    if (el.groupToggle) el.groupToggle.checked = !!item.isGroup;
    if (el.groupMembers) el.groupMembers.classList.toggle('is-hidden', !item.isGroup);
    el.error.textContent = '';
    el.submit.textContent = t('saveChanges');
    el.cancel.classList.remove('is-hidden');
    el.name.focus();
    el.form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function currencyOptions() {
    return CURRENCIES.map(function (entry) {
      return '<option value="' + entry[0] + '">' + entry[0] + ' · ' + entry[1] + '</option>';
    }).join('');
  }

  function buildCurrencies() {
    if (el.currency) {
      el.currency.innerHTML = currencyOptions();
      el.currency.value = state.currency;
    }
    if (el.defaultCurrency) {
      el.defaultCurrency.innerHTML = currencyOptions();
      el.defaultCurrency.value = state.currency;
    }
    if (el.memberUnit) el.memberUnit.innerHTML = unitOptions();
    if (el.modalMemberUnit) el.modalMemberUnit.innerHTML = unitOptions();
  }

  function applyDateFormat() {
    if (!el.added || !el.expires || !el.dateBtn) return;
    var unix = state.dateFormat === 'unix';
    el.dateBtn.textContent = unix ? 'UNIX' : 'ISO';
    el.added.placeholder = unix ? '1764240000' : '2026-01-31T12:00:00Z';
    el.expires.placeholder = unix ? '1764844800' : '2026-02-07T12:00:00Z';
  }

  function renderProfileSelect() {
    if (!el.profileSelect) return;
    el.profileSelect.innerHTML = state.profiles.map(function (profile) {
      return '<option value="' + esc(profile.id) + '">' + esc(profile.name) + '</option>';
    }).join('');
    el.profileSelect.value = state.activeProfile;
    if (el.profileField) el.profileField.classList.toggle('is-hidden', state.profiles.length < 2);
  }

  function initMain() {
    el.form.addEventListener('submit', async function (event) {
      event.preventDefault();
      el.error.textContent = '';

      var name = el.name.value.trim();
      var qty = Number(el.qty.value);
      var price = Number(el.price.value);
      var addedAt = parseDate(el.added.value);
      var expiresAt = parseDate(el.expires.value);

      if (!name) return fail(t('errName'));
      if (!(qty > 0)) return fail(t('errQty'));
      if (!(price >= 0)) return fail(t('errPrice'));
      if (addedAt === null) return fail(t('errAdded'));
      if (expiresAt === null) return fail(t('errExpires'));

      var checked = el.form.querySelector('input[name="location"]:checked');
      var old = state.editingId ? state.items.find(function (entry) { return entry.id === state.editingId; }) : null;
      var item = {
        id: old ? old.id : (window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'i' + Date.now() + Math.random().toString(36).slice(2)),
        name: name,
        qty: qty,
        unit: el.unit.value,
        price: price,
        currency: el.currency.value,
        addedAt: addedAt,
        expiresAt: expiresAt,
        location: checked ? checked.value : 'fridge',
        profileId: el.profileSelect ? el.profileSelect.value : state.activeProfile,
        isGroup: !!el.groupToggle.checked,
        children: el.groupToggle.checked ? state.pendingMembers.slice() : [],
        screenshots: state.pendingShots.slice(),
        lang: state.language,
        notifiedSoon: old ? !!old.notifiedSoon : false,
        notifiedExpired: old ? !!old.notifiedExpired : false
      };

      try {
        await putItem(item);
      } catch (err) {
        return fail(t(err.name === 'QuotaExceededError' ? 'errQuota' : 'errSave'));
      }
      resetForm();
      await load();
      checkExpiry();
    });

    el.cancel.addEventListener('click', resetForm);

    document.querySelectorAll('[data-stamp]').forEach(function (button) {
      button.addEventListener('click', function () {
        var target = button.getAttribute('data-stamp') === 'added' ? el.added : el.expires;
        var offset = button.getAttribute('data-stamp') === 'expires' ? 7 * DAY : 0;
        target.value = formatDate(Date.now() + offset);
      });
    });

    el.addShot.addEventListener('click', function () { openCamera('item'); });
    el.chooseShot.addEventListener('click', function () { el.shotInput.click(); });

    el.groupToggle.addEventListener('change', function () {
      el.groupMembers.classList.toggle('is-hidden', !el.groupToggle.checked);
    });

    el.addMember.addEventListener('click', function () {
      var added = addPendingMember(
        el.memberName.value.trim(),
        Number(el.memberQty.value),
        el.memberUnit.value,
        el.memberPrice.value
      );
      if (added) {
        el.memberName.value = '';
        el.memberQty.value = '';
        el.memberPrice.value = '';
      }
    });

    el.memberPreviews.addEventListener('click', function (event) {
      var button = event.target.closest('button[data-remove-member]');
      if (!button) return;
      state.pendingMembers.splice(Number(button.getAttribute('data-remove-member')), 1);
      renderMemberPreviews();
    });

    el.modalMemberClose.addEventListener('click', function () {
      el.memberModal.classList.add('is-hidden');
      state.memberGroupId = null;
    });

    el.modalMemberAdd.addEventListener('click', async function () {
      var group = state.items.find(function (entry) { return entry.id === state.memberGroupId; });
      if (!group) return;
      var name = el.modalMemberName.value.trim();
      var qty = Number(el.modalMemberQty.value);
      if (!name || !(qty > 0)) return;
      group.children = group.children || [];
      group.children.push({
        id: 'm' + Date.now() + Math.random().toString(36).slice(2, 6),
        name: name,
        qty: qty,
        unit: el.modalMemberUnit.value,
        price: el.modalMemberPrice.value === '' ? null : Number(el.modalMemberPrice.value)
      });
      try {
        await putItem(group);
        await load();
        toast(t('memberAdded'));
      } catch (e) { /* ignore */ }
      el.modalMemberName.value = '';
      el.modalMemberQty.value = '';
      el.modalMemberPrice.value = '';
      el.memberModal.classList.add('is-hidden');
      state.memberGroupId = null;
    });
    el.shotInput.addEventListener('change', function () {
      addShots(Array.prototype.slice.call(el.shotInput.files || []));
      el.shotInput.value = '';
    });
    el.shotPreviews.addEventListener('click', function (event) {
      var remove = event.target.closest('button[data-remove-shot]');
      if (remove) {
        state.pendingShots.splice(Number(remove.getAttribute('data-remove-shot')), 1);
        renderShotPreviews();
        return;
      }
      var preview = event.target.closest('img[data-preview]');
      if (preview) openLightbox(state.pendingShots[Number(preview.getAttribute('data-preview'))]);
    });

    el.search.addEventListener('input', function () { state.search = el.search.value; render(); });
    el.sort.addEventListener('change', function () { state.sort = el.sort.value; render(); });

    el.filters.addEventListener('click', function (event) {
      var button = event.target.closest('button[data-filter]');
      if (!button) return;
      state.filter = button.getAttribute('data-filter');
      el.filters.querySelectorAll('button').forEach(function (item) {
        item.classList.toggle('is-active', item === button);
      });
      render();
    });

    el.list.addEventListener('click', function (event) {
      var image = event.target.closest('img[data-shot]');
      if (image) {
        var article = image.closest('.item');
        var item = state.items.find(function (entry) { return entry.id === article.getAttribute('data-id'); });
        if (item) openLightbox((item.screenshots || [])[Number(image.getAttribute('data-index'))]);
        return;
      }
      var button = event.target.closest('button[data-act]');
      if (!button) return;
      var id = button.getAttribute('data-id');
      if (button.getAttribute('data-act') === 'del') {
        if (!window.confirm(t('deleteConfirm'))) return;
        deleteItem(id).then(load).catch(function () { /* ignore */ });
      } else if (button.getAttribute('data-act') === 'out') {
        takeOut(id);
      } else if (button.getAttribute('data-act') === 'share') {
        var shared = state.items.find(function (entry) { return entry.id === id; });
        if (shared) shareItem(shared);
      } else if (button.getAttribute('data-act') === 'member') {
        state.memberGroupId = id;
        el.memberModal.classList.remove('is-hidden');
      } else {
        startEdit(id);
      }
    });

    el.dateBtn.addEventListener('click', function () {
      state.dateFormat = state.dateFormat === 'iso' ? 'unix' : 'iso';
      saveLocalSettings();
      [el.added, el.expires].forEach(function (input) {
        var ms = parseDate(input.value);
        if (ms !== null) input.value = formatDate(ms);
      });
      applyDateFormat();
      render();
    });
  }

  /* ---------- notifications ---------- */

  function updateAlertsUI() {
    if (!el.alerts) return;
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      el.alerts.textContent = t('alertsUnavailable');
      el.alerts.disabled = true;
      return;
    }
    el.alerts.textContent = Notification.permission === 'granted' ? t('alertsOn') : t('enableAlerts');
  }

  async function checkExpiry() {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (Date.now() - state.lastCheck < 30000) return;
    state.lastCheck = Date.now();

    var registration;
    try { registration = await navigator.serviceWorker.ready; } catch (e) { return; }
    var items;
    try { items = await getAll(); } catch (e) { return; }

    var now = Date.now();
    var changed = false;
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (item.takenOut) continue;
      var lang = item.lang || state.language;
      var title = null;
      var body = null;
      var flag = null;

      if (item.expiresAt <= now && !item.notifiedExpired) {
        flag = 'notifiedExpired';
        title = tr(lang, 'notifExpiredTitle', { name: item.name });
        body = tr(lang, 'notifWasDue', { date: new Date(item.expiresAt).toISOString() });
      } else if (item.expiresAt > now && item.expiresAt - now <= DAY && !item.notifiedSoon) {
        flag = 'notifiedSoon';
        title = tr(lang, 'notifSoonTitle', { name: item.name });
        body = tr(lang, 'notifExpires', { date: new Date(item.expiresAt).toISOString() });
      }

      if (flag) {
        try {
          await registration.showNotification(title, {
            body: body,
            tag: 'fridge-' + item.id,
            icon: asset('icon-192.png'),
            badge: asset('icon-96.png'),
            data: { url: appRoot() }
          });
        } catch (e) { /* permission may be absent */ }
        item[flag] = true;
        try { await putItem(item); } catch (e) { /* ignore */ }
        changed = true;
      }
    }
    if (changed) await load();
  }

  function initNotifications() {
    if (el.alerts) {
      el.alerts.addEventListener('click', async function () {
        if (!('Notification' in window)) return;
        var permission = await Notification.requestPermission();
        if (permission === 'granted') {
          try {
            var registration = await navigator.serviceWorker.ready;
            if (registration.periodicSync) {
              await registration.periodicSync.register('expiry-check', { minInterval: 12 * 60 * 60 * 1000 });
            }
          } catch (e) { /* periodic sync is optional */ }
          toast(t('alertsEnabled'));
          checkExpiry();
        }
        updateAlertsUI();
      });
    }
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) checkExpiry();
    });
    setInterval(checkExpiry, 60000);
  }

  /* ---------- settings page ---------- */

  function profileName() {
    return el.newProfile.value.trim() || t('fridge') + ' ' + (state.profiles.length + 1);
  }

  function renderProfiles() {
    if (!el.profileList) return;
    el.profileList.innerHTML = state.profiles.map(function (profile) {
      var active = profile.id === state.activeProfile;
      return '<div class="profile-row">' +
        '<span class="profile-row__name">' + esc(profile.name) + '</span>' +
        (active ? '<span class="profile-row__active">' + esc(t('active')) + '</span>' : '') +
        '<button class="btn btn--chip" type="button" data-profile="switch" data-id="' + esc(profile.id) + '">' + esc(profile.name) + '</button>' +
        '<button class="btn btn--chip" type="button" data-profile="rename" data-id="' + esc(profile.id) + '">' + esc(t('renameProfile')) + '</button>' +
        '<button class="btn btn--chip" type="button" data-profile="delete" data-id="' + esc(profile.id) + '">' + esc(t('deleteProfile')) + '</button>' +
        '</div>';
    }).join('');
  }

  async function switchProfile(id) {
    state.activeProfile = id;
    saveLocalSettings();
    renderProfiles();
    renderProfileSelect();
    await load();
  }

  async function deleteProfile(id) {
    if (state.profiles.length < 2) return toast(t('lastProfile'));
    if (!window.confirm(t('deleteProfileConfirm'))) return;
    var items = await getAll();
    for (var i = 0; i < items.length; i++) {
      if ((items[i].profileId || 'default') === id) {
        try { await deleteItem(items[i].id); } catch (e) { /* ignore */ }
      }
    }
    state.profiles = state.profiles.filter(function (profile) { return profile.id !== id; });
    if (state.activeProfile === id) state.activeProfile = state.profiles[0].id;
    saveLocalSettings();
    renderProfiles();
    renderProfileSelect();
    await load();
  }

  function backupName() {
    return 'fridge-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  }

  async function buildExport() {
    return {
      app: 'fridge-pwa',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: {
        theme: state.theme,
        language: state.language,
        activeProfile: state.activeProfile,
        dateFormat: state.dateFormat,
        currency: state.currency
      },
      profiles: state.profiles.slice(),
      items: await getAll()
    };
  }

  function downloadFile(content, name, type) {
    var url = URL.createObjectURL(new Blob([content], { type: type }));
    var link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  async function exportData() {
    var text = JSON.stringify(await buildExport(), null, 2);
    var name = backupName();
    if (window.showSaveFilePicker) {
      try {
        var handle = await window.showSaveFilePicker({
          suggestedName: name,
          types: [{ description: 'Fridge backup', accept: { 'application/json': ['.json'] } }]
        });
        var writable = await handle.createWritable();
        await writable.write(new Blob([text], { type: 'application/json' }));
        await writable.close();
        toast(t('exportDone'));
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    downloadFile(text, name, 'application/json');
    toast(t('exportDone'));
  }

  function pickImportFile() {
    if (window.showOpenFilePicker) {
      return window.showOpenFilePicker({
        types: [{ description: 'Fridge backup', accept: { 'application/json': ['.json'] } }]
      }).then(function (handles) { return handles[0].getFile(); })
        .catch(function (e) {
          if (e.name === 'AbortError') return null;
          throw e;
        });
    }
    return new Promise(function (resolve, reject) {
      var input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json,.json';
      input.onchange = function () { resolve(input.files[0] || null); };
      input.onerror = function () { reject(new Error('file')); };
      input.click();
    });
  }

  async function restoreData(data) {
    if (!data || data.app !== 'fridge-pwa' || !Array.isArray(data.items) || !Array.isArray(data.profiles)) {
      throw new Error(t('importInvalid'));
    }
    if (!window.confirm(t('importConfirm'))) return;

    await clearItems();
    for (var i = 0; i < data.items.length; i++) {
      var item = data.items[i];
      if (!item || !item.id) continue;
      item.screenshots = Array.isArray(item.screenshots) ? item.screenshots : [];
      await putItem(item);
    }

    state.profiles = data.profiles.length ? data.profiles : [{ id: 'default', name: t('fridge') }];
    var settings = data.settings || {};
    state.theme = settings.theme === 'light' || settings.theme === 'dark' ? settings.theme : 'system';
    state.language = settings.language === 'zh' ? 'zh' : 'en';
    state.dateFormat = settings.dateFormat === 'unix' ? 'unix' : 'iso';
    state.currency = CURRENCIES.some(function (entry) { return entry[0] === settings.currency; }) ? settings.currency : 'USD';
    state.activeProfile = state.profiles.some(function (profile) { return profile.id === settings.activeProfile; })
      ? settings.activeProfile
      : state.profiles[0].id;

    saveLocalSettings();
    applyTheme();
    applyLanguage();
    applyDateFormat();
    renderProfiles();
    renderProfileSelect();
    await load();
    checkExpiry();
    toast(t('importDone'));
  }

  async function importFromFile(file) {
    if (!file) return;
    try {
      await restoreData(JSON.parse(await file.text()));
    } catch (e) {
      toast(e.message === t('importInvalid') ? e.message : t('importInvalid'));
    }
  }

  async function shareBackup() {
    var text = JSON.stringify(await buildExport());
    var name = backupName();
    var file = new File([text], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Fridge', text: t('shareHint') });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Fridge', text: t('shareHint') });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    downloadFile(text, name, 'application/json');
    toast(t('exportDone'));
  }

  async function shareItem(item) {
    var text = JSON.stringify({ app: 'fridge-pwa-item', item: item }, null, 2);
    var file = new File([text], safeName(item.name) + '.json', { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: item.name });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    downloadFile(text, safeName(item.name) + '.json', 'application/json');
  }

  function initSettings() {
    var themeRadio = el.themeGroup.querySelector('input[value="' + state.theme + '"]');
    if (themeRadio) themeRadio.checked = true;
    var languageRadio = el.languageGroup.querySelector('input[value="' + state.language + '"]');
    if (languageRadio) languageRadio.checked = true;

    el.themeGroup.addEventListener('change', function () {
      state.theme = el.themeGroup.querySelector('input:checked').value;
      saveLocalSettings();
      applyTheme();
    });

    el.defaultCurrency.addEventListener('change', function () {
      state.currency = el.defaultCurrency.value;
      saveLocalSettings();
    });

    el.languageGroup.addEventListener('change', async function () {
      state.language = el.languageGroup.querySelector('input:checked').value;
      saveLocalSettings();
      applyLanguage();
      render();
      var items = await getAll();
      for (var i = 0; i < items.length; i++) {
        items[i].lang = state.language;
        try { await putItem(items[i]); } catch (e) { /* ignore */ }
      }
    });

    el.addProfile.addEventListener('click', function () {
      var profile = { id: 'p' + Date.now() + Math.random().toString(36).slice(2, 6), name: profileName() };
      state.profiles.push(profile);
      state.activeProfile = profile.id;
      el.newProfile.value = '';
      saveLocalSettings();
      renderProfiles();
      renderProfileSelect();
      load();
    });

    el.profileList.addEventListener('click', function (event) {
      var button = event.target.closest('button[data-profile]');
      if (!button) return;
      var id = button.getAttribute('data-id');
      var action = button.getAttribute('data-profile');
      if (action === 'switch') switchProfile(id);
      else if (action === 'delete') deleteProfile(id);
      else {
        var profile = state.profiles.find(function (entry) { return entry.id === id; });
        if (!profile) return;
        var name = window.prompt(t('renameProfile'), profile.name);
        if (name && name.trim()) {
          profile.name = name.trim();
          saveLocalSettings();
          renderProfiles();
          renderProfileSelect();
        }
      }
    });

    el.exportBtn.addEventListener('click', exportData);
    el.importBtn.addEventListener('click', function () {
      pickImportFile().then(importFromFile).catch(function () { toast(t('importInvalid')); });
    });
    el.importFile.addEventListener('change', function () {
      importFromFile(el.importFile.files[0]);
      el.importFile.value = '';
    });
    el.shareBtn.addEventListener('click', shareBackup);

    renderProfiles();
  }

  /* ---------- to-buy page ---------- */

  function renderBuy() {
    if (!el.buyList) return;
    var items = buyItems();
    var done = items.filter(function (item) { return !!item.checked; }).length;
    if (el.buyProgress) el.buyProgress.textContent = t('buyProgress', { n: done, total: items.length });
    if (el.buyProgressBar && el.buyProgressBar.firstElementChild) {
      el.buyProgressBar.firstElementChild.style.width = (items.length ? Math.round(done / items.length * 100) : 0) + '%';
    }

    if (!items.length) {
      el.buyList.innerHTML = '<div class="empty"><strong>' + esc(t('emptyTitle')) + '</strong>' + esc(t('buyEmpty')) + '</div>';
      return;
    }

    el.buyList.innerHTML = items.map(function (item) {
      var id = esc(item.id);
      var name = esc(item.name);
      var checked = !!item.checked;
      var photo = item.shot
        ? '<p class="buy-item__photo"><img src="' + esc(item.shot) + '" alt="" data-buy-photo="' + id + '"></p>'
        : '';
      var label = checked ? t('inBag') : t('putInBag');
      return '<article class="buy-item' + (checked ? ' buy-item--done' : '') + '" data-id="' + id + '">' +
        '<button class="tick" type="button" data-buy="tick" data-id="' + id + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + (checked ? '✓' : '') + '</button>' +
        '<div class="buy-item__body">' +
          '<h3 class="buy-item__name">' + name + '</h3>' +
          (item.qty ? '<span class="buy-item__tag">' + esc(item.qty) + '</span>' : '') +
          (checked ? '<span class="tag">' + esc(t('inBag')) + '</span>' : '') +
          photo +
        '</div>' +
        '<span class="item__actions">' +
          '<button class="icon-btn" type="button" data-buy="photo" data-id="' + id + '" aria-label="' + esc(t('chooseFile')) + '" title="' + esc(t('chooseFile')) + '">🖼</button>' +
          (checked ? '<button class="icon-btn" type="button" data-buy="reset" data-id="' + id + '" aria-label="' + esc(t('resetBuy')) + '" title="' + esc(t('resetBuy')) + '">↺</button>' : '') +
          '<button class="icon-btn icon-btn--danger" type="button" data-buy="del" data-id="' + id + '" aria-label="' + esc(t('deleteLabel')) + '" title="' + esc(t('deleteLabel')) + '">✕</button>' +
        '</span>' +
      '</article>';
    }).join('');
  }

  function initBuy() {
    renderBuy();

    el.buyForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      el.buyError.textContent = '';
      var name = el.buyName.value.trim();
      if (!name) {
        el.buyError.textContent = t('errName');
        return;
      }
      var item = {
        id: window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'b' + Date.now() + Math.random().toString(36).slice(2),
        kind: 'buy',
        name: name,
        qty: el.buyQty.value.trim(),
        checked: false,
        shot: null,
        createdAt: Date.now(),
        profileId: state.activeProfile,
        lang: state.language
      };
      try {
        await putItem(item);
      } catch (e) {
        el.buyError.textContent = t('errSave');
        return;
      }
      el.buyName.value = '';
      el.buyQty.value = '';
      await load();
    });

    el.buyList.addEventListener('click', function (event) {
      var image = event.target.closest('img[data-buy-photo]');
      if (image) {
        var photoItem = state.items.find(function (entry) { return entry.id === image.getAttribute('data-buy-photo'); });
        if (photoItem && photoItem.shot) openLightbox(photoItem.shot);
        return;
      }
      var button = event.target.closest('button[data-buy]');
      if (!button) return;
      var id = button.getAttribute('data-id');
      var action = button.getAttribute('data-buy');
      var item = state.items.find(function (entry) { return entry.id === id; });
      if (!item) return;

      if (action === 'tick') {
        openCamera('buy', id);
      } else if (action === 'photo') {
        state.captureId = id;
        el.buyCapture.click();
      } else if (action === 'reset') {
        if (!window.confirm(t('resetBuyConfirm'))) return;
        item.checked = false;
        item.shot = null;
        putItem(item).then(load).catch(function () { /* ignore */ });
      } else if (action === 'del') {
        if (!window.confirm(t('deleteConfirm'))) return;
        deleteItem(id).then(load).catch(function () { /* ignore */ });
      }
    });

    el.buyCapture.addEventListener('change', async function () {
      var file = el.buyCapture.files && el.buyCapture.files[0];
      var id = state.captureId;
      el.buyCapture.value = '';
      state.captureId = null;
      if (!file || !id) return;
      var item = state.items.find(function (entry) { return entry.id === id; });
      if (!item) return;
      try {
        item.shot = await compressImage(file);
        item.checked = true;
        item.checkedAt = Date.now();
        await putItem(item);
        await load();
        toast(t('photoSaved'));
      } catch (e) {
        toast(t('errImage'));
      }
    });

    el.buyCapture.addEventListener('cancel', function () { toast(t('photoRequired')); });
  }

  /* ---------- boot ---------- */

  async function boot() {
    loadLocalSettings();
    applyTheme();
    applyLanguage();
    buildCurrencies();
    applyDateFormat();
    resetForm();
    renderProfileSelect();
    updateAlertsUI();
    initNotifications();
    initLightbox();
    initCamera();
    if (el.form) initMain();
    if (el.profileList) initSettings();
    if (el.buyForm) initBuy();
    await load();

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register(asset('sw.js'))
          .then(function () { updateAlertsUI(); checkExpiry(); })
          .catch(function () { /* app still works online */ });
      });
    }
  }

  boot();
})();
