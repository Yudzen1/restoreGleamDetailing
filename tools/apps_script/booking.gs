

// ===================== ОНЛАЙН-ЗАПИСЬ · ЦЕНЫ · ПОДТВЕРЖДЕНИЯ · НАПОМИНАНИЯ · ДОЖИМ =====================
// Клиент выбирает окно на restoregleam.vip/book.html -> слот блокируется в календаре (LockService, без двойных записей)
// -> клиент подтверждает email (защита от фиктивных заявок) -> стандартный заказ подтверждается сам, нестандартный —
// кнопкой владельца -> подтверждение, напоминание за сутки, отмена/перенос по ссылке, просьба об отзыве, напоминание через 90 дней.
// Неподтверждённые брони освобождаются автоматически.
// Цены и часы работы владелец меняет во вкладках «Prices» и «Booking Settings» CRM-таблицы.
const BK = {
  WEB_APP: 'https://script.google.com/macros/s/AKfycbxhT55oiZDuvLfCWeIitxBlU5D1R8RikS0BjmEisOTlco4TuhTInvGxKmkSM90qqKmw0w/exec',
  BOOK_URL: 'https://restoregleam.vip/book.html',
  PHONE: '(847) 964-3474',
  REPLY_TO: 'restoregleamdetailing@gmail.com',
  PRICES_TAB: 'Prices',
  SETTINGS_TAB: 'Booking Settings',
  SKIP_IDS: ['RG-20261114-001'],
  REVIEW_URL: 'https://search.google.com/local/writereview?placeid=ChIJqwL_-cYt-U8R5Iem8R6fkfo'
};
const BK_SERVICES = [
  ['Interior Detailing', 3],
  ['Exterior Wash & Wax', 2],
  ['Interior + Exterior Detailing', 5],
  ['Paint Correction / Polishing', 6],
  ['Ceramic Coating', 8],
  ['Headlight Restoration', 1.5],
  ['Touch-Up Paint', 2],
  ['Boat Detailing', 5]
];
const BK_DEFAULT_SETTINGS = [
  ['Calendar ID', 'primary', 'Календарь, в котором проверяется занятость и создаются записи'],
  ['Work days', 'Mon,Tue,Wed,Thu,Fri,Sat', 'Дни работы через запятую: Mon,Tue,Wed,Thu,Fri,Sat,Sun'],
  ['Day start', '09:00', 'Начало первого окна'],
  ['Day end', '18:00', 'Работа должна закончиться не позже'],
  ['Slot step (minutes)', '60', 'Шаг между вариантами начала'],
  ['Travel buffer (minutes)', '45', 'Запас на дорогу между записями'],
  ['Minimum notice (hours)', '18', 'Не раньше чем через N часов от текущего момента'],
  ['Days ahead', '21', 'На сколько дней вперёд показывать окна'],
  ['Auto-confirm', 'STANDARD', 'STANDARD = стандартные заказы подтверждаются сами (цена есть в Prices, состояние не Heavy, ZIP в зоне, услуга не из списка ниже); NO = всё ждёт владельца; YES = подтверждать всё'],
  ['Owner-review services', 'Ceramic Coating,Paint Correction / Polishing,Boat Detailing,Touch-Up Paint', 'Эти услуги всегда идут на подтверждение владельцу'],
  ['Service ZIP prefixes', '600,606', 'Начало ZIP-кодов зоны выезда; другие ZIP — к владельцу'],
  ['Email verify window (hours)', '2', 'Сколько держать слот, пока клиент не подтвердит email'],
  ['Owner confirm window (hours)', '12', 'Через сколько часов неподтверждённая владельцем бронь освобождается'],
  ['Customer cancel cutoff (hours)', '12', 'Клиент может сам отменить или перенести не позже чем за N часов'],
  ['Review request', 'YES', 'YES = через 3 ч после подтверждённой записи клиенту уходит просьба об отзыве'],
  ['Maintenance reminders', 'YES', 'YES = через 90 дней клиентам с согласием уходит напоминание о повторном детейлинге'],
  ['Follow-up emails', 'YES', 'YES = 1-е письмо через 24 ч, 2-е через 4 дня тем, кто не записался']
];

function bkTz_() { return (typeof CONFIG !== 'undefined' && CONFIG.TIMEZONE) || 'America/Chicago'; }
function bkFmt_(d, f) { return Utilities.formatDate(d, bkTz_(), f); }
// Даты для клиентов — всегда по-английски, независимо от языка проекта
const BK_DOW = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const BK_MON = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function bkDayEn_(d) { return BK_DOW[Number(bkFmt_(d, 'u'))] + ', ' + BK_MON[Number(bkFmt_(d, 'M'))] + ' ' + Number(bkFmt_(d, 'd')); }
function bkTimeEn_(d) { const h = Number(bkFmt_(d, 'H')); return ((h + 11) % 12 + 1) + ':' + bkFmt_(d, 'mm') + (h < 12 ? ' AM' : ' PM'); }
function bkWhenEn_(d) { return bkDayEn_(d) + ' at ' + bkTimeEn_(d); }
function bkParse_(s) { return Utilities.parseDate(s, bkTz_(), 'yyyy-MM-dd HH:mm'); }
function bkSs_() { return SpreadsheetApp.openById(CONFIG.SHEET_ID); }
function bkEsc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

/** Запусти один раз: создаёт вкладки Prices и Booking Settings и почасовой обработчик. */
function setupBooking() {
  const ss = bkSs_();
  let p = ss.getSheetByName(BK.PRICES_TAB);
  if (!p) {
    p = ss.insertSheet(BK.PRICES_TAB);
    p.appendRow(['Service', 'Duration (hours)', 'Sedan / Coupe ($)', 'SUV / Pickup ($)', 'Minivan / 3-row / Large ($)', 'Heavy condition add (%)', 'Show price online (YES/NO)', 'Notes']);
    BK_SERVICES.forEach(s => p.appendRow([s[0], s[1], '', '', '', '', 'YES', '']));
    p.setFrozenRows(1);
    p.getRange(1, 1, 1, 8).setFontWeight('bold');
    p.getRange('C2:F' + (BK_SERVICES.length + 1)).setBackground('#fff8dc');
    p.getRange('H2').setValue('Заполните цены (жёлтые ячейки). Пока ячейка пустая, клиенту показывается «цену подтвердит владелец».');
  }
  let s = ss.getSheetByName(BK.SETTINGS_TAB);
  if (!s) {
    s = ss.insertSheet(BK.SETTINGS_TAB);
    s.appendRow(['Setting', 'Value', 'Описание']);
    BK_DEFAULT_SETTINGS.forEach(r => s.appendRow(r));
    s.setFrozenRows(1);
    s.getRange(1, 1, 1, 3).setFontWeight('bold');
  }
  const have = s.getDataRange().getDisplayValues().map(r => String(r[0]).trim());
  BK_DEFAULT_SETTINGS.forEach(r => { if (have.indexOf(r[0]) < 0) s.appendRow(r); });
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('bk_v2_settings')) {
    const vals = s.getDataRange().getDisplayValues();
    for (let i = 1; i < vals.length; i++) if (vals[i][0] === 'Auto-confirm') { s.getRange(i + 1, 2).setValue('STANDARD'); s.getRange(i + 1, 3).setValue(BK_DEFAULT_SETTINGS.filter(x => x[0] === 'Auto-confirm')[0][2]); }
    props.setProperty('bk_v2_settings', '1');
  }
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'bookingHourly').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('bookingHourly').timeBased().everyHours(1).create();
  CalendarApp.getDefaultCalendar(); // запрашивает доступ к календарю при первом запуске
  return 'ok';
}

function bkSettings_() {
  const out = {};
  BK_DEFAULT_SETTINGS.forEach(r => out[r[0]] = r[1]);
  const s = bkSs_().getSheetByName(BK.SETTINGS_TAB);
  if (s) s.getDataRange().getDisplayValues().slice(1).forEach(r => { if (r[0]) out[String(r[0]).trim()] = String(r[1]).trim(); });
  return out;
}

function bkPrices_() {
  const out = {};
  BK_SERVICES.forEach(s => out[s[0]] = { duration: s[1], prices: {}, heavy: 0, show: true });
  const p = bkSs_().getSheetByName(BK.PRICES_TAB);
  if (!p) return out;
  p.getDataRange().getValues().slice(1).forEach(r => {
    const name = String(r[0]).trim();
    if (!name) return;
    const num = v => (v === '' || v == null || isNaN(Number(v))) ? null : Number(v);
    out[name] = {
      duration: num(r[1]) || (out[name] && out[name].duration) || 3,
      prices: { sedan: num(r[2]), suv: num(r[3]), large: num(r[4]) },
      heavy: num(r[5]) || 0,
      show: String(r[6]).toUpperCase() !== 'NO'
    };
  });
  return out;
}

/** Предварительная стоимость по утверждённым ценам владельца. null — если цена не заполнена. */
function bkEstimate_(service, size, condition) {
  const p = bkPrices_()[service];
  if (!p) return null;
  const key = ({ 'Sedan / Coupe': 'sedan', 'SUV / Pickup': 'suv', 'Minivan / 3-row / Large': 'large', 'Boat': 'sedan' })[size] || 'sedan';
  let base = p.prices[key];
  if (base == null) return null;
  if (String(condition).toLowerCase().indexOf('heavy') === 0 && p.heavy) base = Math.round(base * (1 + p.heavy / 100));
  return { amount: base, show: p.show, text: '$' + base + ' (estimate; final price is confirmed after we see the vehicle)' };
}

function bkCal_() {
  const id = bkSettings_()['Calendar ID'] || 'primary';
  return id === 'primary' ? CalendarApp.getDefaultCalendar() : CalendarApp.getCalendarById(id);
}

/** Свободные окна по дням для услуги. Занятость = все события календаря (включая неподтверждённые брони) + запас на дорогу. */
function bkAvailability_(service) {
  const set = bkSettings_();
  const pr = bkPrices_()[service];
  if (!pr) throw new Error('Unknown service');
  const durMin = Math.round(pr.duration * 60);
  const step = Number(set['Slot step (minutes)']) || 60;
  const buf = Number(set['Travel buffer (minutes)']) || 0;
  const minNotice = (Number(set['Minimum notice (hours)']) || 18) * 3600000;
  const daysAhead = Math.min(Number(set['Days ahead']) || 21, 60);
  const DN = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7 };
  const workDays = String(set['Work days']).split(',').map(x => DN[x.trim().slice(0, 3).toLowerCase()]).filter(Boolean);
  const now = new Date();
  const first = bkParse_(bkFmt_(now, 'yyyy-MM-dd') + ' 00:00');
  const last = new Date(first.getTime() + (daysAhead + 1) * 86400000);
  const busy = bkCal_().getEvents(first, last)
    .filter(ev => !ev.isAllDayEvent() || /busy|off|hold|✅|⏳/i.test(ev.getTitle()))
    .map(ev => [ev.getStartTime().getTime() - buf * 60000, ev.getEndTime().getTime() + buf * 60000]);
  const days = {};
  for (let i = 0; i <= daysAhead; i++) {
    const dayStr = bkFmt_(new Date(first.getTime() + i * 86400000 + 12 * 3600000), 'yyyy-MM-dd');
    const dow = Number(bkFmt_(bkParse_(dayStr + ' 12:00'), 'u'));
    if (workDays.indexOf(dow) < 0) continue;
    const dayStart = bkParse_(dayStr + ' ' + (set['Day start'] || '09:00'));
    const dayEnd = bkParse_(dayStr + ' ' + (set['Day end'] || '18:00'));
    const slots = [];
    for (let t = dayStart.getTime(); t + durMin * 60000 <= dayEnd.getTime(); t += step * 60000) {
      if (t < now.getTime() + minNotice) continue;
      const e = t + durMin * 60000;
      if (busy.some(b => t < b[1] && e > b[0])) continue;
      slots.push(bkFmt_(new Date(t), 'HH:mm'));
    }
    if (slots.length) days[dayStr] = slots;
  }
  return { service: service, durationHours: pr.duration, days: days };
}

function bkJson_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function bkHtml_(title, body) {
  return HtmlService.createHtmlOutput('<meta name="viewport" content="width=device-width,initial-scale=1"><div style="font-family:Arial,sans-serif;max-width:560px;margin:40px auto;padding:0 16px;line-height:1.5"><h2>' + bkEsc_(title) + '</h2><div>' + body + '</div></div>').setTitle(title);
}
function bkBtn_(href, label) { return '<p><a href="' + bkEsc_(href) + '" target="_top" style="display:inline-block;padding:12px 18px;background:#1a73e8;color:#fff;border-radius:8px;text-decoration:none;font-weight:bold">' + bkEsc_(label) + '</a></p>'; }
function bkProps_() { return PropertiesService.getScriptProperties(); }
// Внимание: параметры c и sid зарезервированы Apps Script — используем k.
function bkGetRef_(prefix, token) {
  if (!token || !/^[a-f0-9]{32}$/.test(token)) return null;
  const raw = bkProps_().getProperty(prefix + token);
  return raw ? JSON.parse(raw) : null;
}
function bkManageUrl_(ct) { return BK.WEB_APP + '?action=manage&k=' + ct; }

/** Маршрутизация GET-запросов веб-приложения (вызывается из doGet). */
function bkHandleGet_(e) {
  const p = (e && e.parameter) || {};
  if (p.action === 'availability') {
    try {
      const a = bkAvailability_(p.service);
      const est = bkEstimate_(p.service, p.size, p.condition);
      a.estimate = est && est.show ? est.text : null;
      return bkJson_(Object.assign({ status: 'ok' }, a));
    } catch (err) {
      return bkJson_({ status: 'error', message: String(err.message || err) });
    }
  }
  if (p.action === 'confirm' || p.action === 'decline') return bkOwnerAction_(p.action, p.t, p.go);
  if (p.action === 'verify') return bkVerify_(p.k);
  if (p.action === 'manage') return bkManage_(p.k);
  if (p.action === 'cancel') return bkCustomerCancel_(p.k, p.go);
  if (p.action === 'unsub') return bkUnsub_(p.k);
  return null;
}

/** Стандартный ли заказ (можно подтвердить без владельца). */
function bkIsStandard_(b, est, set) {
  const reasons = [];
  if (!est) reasons.push('нет цены в Prices');
  if (/^heavy/i.test(b.condition)) reasons.push('тяжёлое состояние');
  const ownerList = String(set['Owner-review services'] || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  if (ownerList.indexOf(String(b.service).toLowerCase()) >= 0) reasons.push('услуга требует осмотра');
  const zips = String(set['Service ZIP prefixes'] || '').split(',').map(x => x.trim()).filter(Boolean);
  if (zips.length && !zips.some(z => String(b.zip).indexOf(z) === 0)) reasons.push('ZIP вне зоны');
  if (!b.address) reasons.push('нет адреса');
  if (b.size === 'Boat') reasons.push('лодка');
  if (String(b.notes).length > 250) reasons.push('длинный комментарий');
  return { ok: reasons.length === 0, reason: reasons.join(', ') || 'стандартный' };
}

function bkFindActive_(phone, email) {
  const now = new Date();
  const digits = String(phone).replace(/\D/g, '').slice(-10);
  return bkCal_().getEvents(now, new Date(now.getTime() + 90 * 86400000)).filter(ev => {
    const d = bkParseDesc_(ev.getDescription());
    if (!d['Lead ID'] || !/PENDING|CONFIRMED/.test(d['Status'] || '')) return false;
    return (digits && String(d['Phone'] || '').replace(/\D/g, '').slice(-10) === digits) ||
      (email && String(d['Email'] || '').toLowerCase() === email.toLowerCase());
  });
}

/** Создание брони (вызывается из doPost, когда action = 'book'). Слот держится до подтверждения email клиентом. */
function bkBook_(data) {
  const c = (v, n) => (typeof clean === 'function' ? clean(v, n || 300) : String(v || '').slice(0, n || 300));
  const b = {
    name: c(data.name, 80), phone: c(data.phone, 30), email: c(data.email, 120).toLowerCase(), vehicle: c(data.vehicle, 120),
    size: c(data.size, 40), condition: c(data.condition, 80), service: c(data.service, 60), zip: c(data.zip, 10),
    address: c(data.address, 160), notes: c(data.notes, 600), date: c(data.date, 10), time: c(data.time, 5),
    source: c(data.source, 40) || 'Website booking', consent: /^(yes|true|on)$/i.test(String(data.consent || '')), r: c(data.r, 40)
  };
  // --- защита от спама и фиктивных заявок ---
  if (data.company) return bkJson_({ status: 'ok', verify: true });                       // honeypot
  const ts = Number(data.ts || 0);
  if (!ts || Date.now() - ts < 4000) return bkJson_({ status: 'error', message: 'Please take a moment to review your details and try again.' });
  if (!b.name || !b.phone || !b.email || !b.service || !b.date || !b.time || !b.zip) {
    return bkJson_({ status: 'error', message: 'Please fill in name, phone, email, ZIP, service, date and time.' });
  }
  if (!/^\S+@\S+\.[a-z]{2,}$/i.test(b.email)) return bkJson_({ status: 'error', message: 'Please enter a valid email so we can send your confirmation.' });
  const digits = b.phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 11) return bkJson_({ status: 'error', message: 'Please enter a valid US phone number.' });
  if (!/^\d{5}$/.test(b.zip)) return bkJson_({ status: 'error', message: 'Please enter a 5-digit ZIP code.' });
  if (/https?:\/\/|www\./i.test(b.name + ' ' + b.notes + ' ' + b.vehicle)) return bkJson_({ status: 'error', message: 'Links are not allowed in the form.' });
  const cache = CacheService.getScriptCache();
  const hourKey = 'bk_rate_' + bkFmt_(new Date(), 'yyyyMMddHH');
  const cnt = Number(cache.get(hourKey) || 0);
  if (cnt >= 12) return bkJson_({ status: 'error', message: 'We are receiving a lot of requests right now. Please call or text ' + BK.PHONE + '.' });
  cache.put(hourKey, String(cnt + 1), 3600);

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return bkJson_({ status: 'error', message: 'Busy, please try again in a moment.' });
  try {
    const oldRef = b.r ? bkGetRef_('cu_', b.r) : null;
    const active = bkFindActive_(b.phone, b.email).filter(ev => !oldRef || ev.getId() !== oldRef.ev);
    if (active.length) {
      return bkJson_({ status: 'exists', message: 'You already have a booking request with us. Please use the "Manage booking" link in your email to change it, or call/text ' + BK.PHONE + '.' });
    }
    const avail = bkAvailability_(b.service);
    if (!(avail.days[b.date] || []).includes(b.time)) {
      return bkJson_({ status: 'taken', message: 'Sorry, that time was just taken. Please pick another slot.', days: avail.days });
    }
    const set = bkSettings_();
    const start = bkParse_(b.date + ' ' + b.time);
    const end = new Date(start.getTime() + avail.durationHours * 3600000);
    const est = bkEstimate_(b.service, b.size, b.condition);
    const std = bkIsStandard_(b, est, set);
    const sheet = getSheet();
    const leadId = nextLeadId(sheet);
    const ot = Utilities.getUuid().replace(/-/g, '');
    const ct = Utilities.getUuid().replace(/-/g, '');
    const desc = ['Lead ID: ' + leadId, 'Status: PENDING VERIFY', 'Name: ' + b.name, 'Service: ' + b.service,
      'Phone: ' + b.phone, 'Email: ' + b.email, 'Vehicle: ' + b.vehicle + ' (' + b.size + ')', 'Condition: ' + b.condition,
      'Address / ZIP: ' + (b.address + ' ' + b.zip).trim(), 'Estimate: ' + (est ? '$' + est.amount : 'not set — owner to price'),
      'Standard: ' + (std.ok ? 'YES' : 'NO — ' + std.reason), 'Consent: ' + (b.consent ? 'YES' : 'NO'), 'Cust: ' + ct,
      'Reschedule of: ' + (oldRef ? oldRef.lead : ''), 'Notes: ' + b.notes.replace(/\n/g, ' ')].join('\n');
    const ev = bkCal_().createEvent('✉️ VERIFY ' + b.service + ' — ' + b.name, start, end, { description: desc, location: (b.address + ' ' + b.zip).trim() });
    bkProps_().setProperty('bk_' + ot, JSON.stringify({ ev: ev.getId(), lead: leadId, ct: ct }));
    bkProps_().setProperty('cu_' + ct, JSON.stringify({ ev: ev.getId(), lead: leadId, ot: ot, old: oldRef ? oldRef.ev : '' }));
    sheet.appendRow([
      leadId, now(), b.source, b.name, b.phone, b.email, 'Booking page', b.vehicle + (b.size ? ' (' + b.size + ')' : ''),
      b.service, b.zip, ['Condition: ' + b.condition, 'Address: ' + b.address, b.notes].filter(Boolean).join(' | '), '',
      est ? est.amount : '', 'Awaiting email verification', 'Held ' + b.date + ' ' + b.time, '', 'n/a', '', '',
      'Calendar event: ' + ev.getId() + ' | Consent: ' + (b.consent ? 'YES' : 'NO') + (oldRef ? ' | Reschedule of ' + oldRef.lead : '')
    ]);
    const hours = Number(set['Email verify window (hours)']) || 2;
    bkMailCustomer_(b.email, 'Please confirm your booking request — Restore Gleam Detailing',
      'Hi ' + b.name + ',\n\nThanks for booking with Restore Gleam Detailing. Please confirm your request by opening this link within ' + hours + ' hours:\n' +
      BK.WEB_APP + '?action=verify&k=' + ct + '\n\nService: ' + b.service + '\nWhen: ' + bkWhenEn_(start) + '\nWhere: ' + (b.address + ' ' + b.zip).trim() +
      '\n\nIf you did not request this, just ignore this email and the time will be released.\n\nRestore Gleam Detailing · ' + BK.PHONE);
    return bkJson_({ status: 'ok', verify: true, leadId: leadId, when: bkWhenEn_(start), hours: hours });
  } finally {
    lock.releaseLock();
  }
}

function bkMailCustomer_(to, subject, body) {
  MailApp.sendEmail({ to: to, subject: subject, body: body, name: 'Restore Gleam Detailing', replyTo: BK.REPLY_TO });
}
function bkMailOwner_(subject, body) {
  MailApp.sendEmail({ to: [CONFIG.NOTIFY_EMAIL, CONFIG.OWNER_COPY_EMAIL].filter(Boolean).join(','), subject: subject, body: body });
}

function bkFindLeadRow_(sheet, leadId) {
  const ids = sheet.getRange(1, 1, sheet.getLastRow(), 1).getValues();
  for (let i = 1; i < ids.length; i++) if (String(ids[i][0]) === leadId) return i + 1;
  return -1;
}
function bkSetLead_(leadId, status, appt) {
  const sheet = getSheet();
  const row = bkFindLeadRow_(sheet, leadId);
  if (row < 0) return;
  if (status) sheet.getRange(row, 14).setValue(status);
  if (appt) sheet.getRange(row, 15).setValue(appt);
}
function bkParseDesc_(desc) {
  const o = {};
  String(desc || '').split('\n').forEach(l => { const i = l.indexOf(': '); if (i > 0 && !(l.slice(0, i) in o)) o[l.slice(0, i)] = l.slice(i + 2); });
  return o;
}
function bkSetStatus_(ev, status, titlePrefix) {
  const d = bkParseDesc_(ev.getDescription());
  ev.setDescription(ev.getDescription().replace(/^Status: .*$/m, 'Status: ' + status));
  ev.setTitle(titlePrefix + d['Service'] + ' — ' + d['Name']);
}
function bkInfo_(ev) {
  const d = bkParseDesc_(ev.getDescription());
  return { d: d, name: d['Name'], email: d['Email'], service: d['Service'], start: ev.getStartTime(), where: d['Address / ZIP'] || '', vehicle: d['Vehicle'] || '' };
}

function bkSendConfirmation_(ev) {
  const i = bkInfo_(ev);
  bkMailCustomer_(i.email, 'Confirmed: ' + i.service + ' on ' + bkWhenEn_(i.start) + ' — Restore Gleam Detailing',
    'Hi ' + i.name + ',\n\nYour appointment is confirmed.\n\nService: ' + i.service + '\nVehicle: ' + i.vehicle + '\nWhen: ' + bkWhenEn_(i.start) +
    '\nWhere: ' + i.where + (/^\$\d/.test(i.d['Estimate'] || '') ? '\nEstimated price: ' + i.d['Estimate'] + ' (final price is confirmed after we see the vehicle)' : '') +
    '\n\nPlease remove personal items from the vehicle before we arrive. We will send a reminder the day before.\n' +
    'Need to cancel or reschedule? ' + bkManageUrl_(i.d['Cust']) + '\nor call/text ' + BK.PHONE + '.\n\nRestore Gleam Detailing');
}

/** Клиент подтвердил email: стандартный заказ — автоподтверждение, иначе — владельцу. */
function bkVerify_(ct) {
  const ref = bkGetRef_('cu_', ct);
  if (!ref) return bkHtml_('Link expired', 'This link is no longer valid. Please book again at <a href="' + BK.BOOK_URL + '">' + BK.BOOK_URL + '</a> or call ' + BK.PHONE + '.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const ev = bkCal_().getEventById(ref.ev);
    if (!ev) return bkHtml_('Time released', 'This request expired and the time was released. Please book again at <a href="' + BK.BOOK_URL + '">' + BK.BOOK_URL + '</a>.');
    const i = bkInfo_(ev);
    if (i.d['Status'] !== 'PENDING VERIFY') return bkManage_(ct);
    const set = bkSettings_();
    const mode = String(set['Auto-confirm']).toUpperCase();
    const auto = mode === 'YES' || (mode === 'STANDARD' && /^YES/.test(i.d['Standard'] || ''));
    if (ref.old) bkReleaseOld_(ref.old, i.d['Lead ID']);
    if (auto) {
      bkSetStatus_(ev, 'CONFIRMED', '✅ ');
      bkSetLead_(i.d['Lead ID'], 'Booked', 'Confirmed ' + bkFmt_(i.start, 'yyyy-MM-dd HH:mm'));
      bkProps_().deleteProperty('bk_' + ref.ot);
      bkSendConfirmation_(ev);
      bkMailOwner_('✅ Новый заказ подтверждён автоматически: ' + i.service + ' — ' + bkFmt_(i.start, 'dd.MM HH:mm'),
        bkOwnerSummary_(ev) + '\n\nЗаказ стандартный (цена из Prices, зона выезда, обычное состояние) — клиенту ушло подтверждение. Отменить можно в календаре; клиенту тогда позвоните.');
      return bkHtml_('✅ You are booked', 'Your ' + bkEsc_(i.service) + ' appointment is confirmed for <b>' + bkEsc_(bkWhenEn_(i.start)) + '</b>. A confirmation email is on its way.' + bkBtn_(bkManageUrl_(ct), 'Manage booking'));
    }
    bkSetStatus_(ev, 'PENDING OWNER', '⏳ HOLD ');
    bkSetLead_(i.d['Lead ID'], 'Booking requested', 'Pending owner ' + bkFmt_(i.start, 'yyyy-MM-dd HH:mm'));
    const yes = BK.WEB_APP + '?action=confirm&t=' + ref.ot, no = BK.WEB_APP + '?action=decline&t=' + ref.ot;
    bkMailOwner_('🗓 Подтвердите запись: ' + i.service + ' — ' + bkFmt_(i.start, 'dd.MM HH:mm') + ' — ' + i.name,
      bkOwnerSummary_(ev) + '\n\nПочему не автоматически: ' + String(i.d['Standard']).replace(/^NO — /, '') +
      '\nСлот держится ' + (Number(set['Owner confirm window (hours)']) || 12) + ' ч, потом освободится сам.\n\n✅ ПОДТВЕРДИТЬ:\n' + yes + '\n\n❌ ОТКЛОНИТЬ:\n' + no);
    bkMailCustomer_(i.email, 'We received your booking request — Restore Gleam Detailing',
      'Hi ' + i.name + ',\n\nThanks! Your request for ' + i.service + ' on ' + bkWhenEn_(i.start) + ' is held for you. We will review your vehicle details and confirm shortly.\n' +
      'If you have photos of the areas that need attention, just reply with them.\n\nManage or cancel: ' + bkManageUrl_(ct) + '\n\nRestore Gleam Detailing · ' + BK.PHONE);
    return bkHtml_('Thanks — request received', 'Your time (<b>' + bkEsc_(bkWhenEn_(i.start)) + '</b>) is held. We will confirm by email shortly.' + bkBtn_(bkManageUrl_(ct), 'Manage booking'));
  } finally { lock.releaseLock(); }
}

function bkOwnerSummary_(ev) {
  const d = bkParseDesc_(ev.getDescription());
  return 'Клиент: ' + d['Name'] + '\nТелефон: ' + d['Phone'] + '\nEmail: ' + d['Email'] + '\nУслуга: ' + d['Service'] + '\nАвто: ' + d['Vehicle'] +
    '\nСостояние: ' + d['Condition'] + '\nАдрес/ZIP: ' + d['Address / ZIP'] + '\nКогда: ' + bkFmt_(ev.getStartTime(), 'dd.MM.yyyy HH:mm') +
    '\nОценка по прайсу: ' + d['Estimate'] + '\nКомментарий: ' + d['Notes'] + '\nLead ID: ' + d['Lead ID'] + (d['Reschedule of'] ? '\nПеренос записи: ' + d['Reschedule of'] : '');
}

function bkReleaseOld_(evId, newLead) {
  const old = bkCal_().getEventById(evId);
  if (!old) return;
  const d = bkParseDesc_(old.getDescription());
  old.deleteEvent();
  bkSetLead_(d['Lead ID'], 'Rescheduled', 'Moved to ' + newLead);
}

/** Кнопки владельца из письма. Токен одноразовый и работает только для брони в статусе PENDING OWNER. */
function bkOwnerAction_(action, token, go) {
  const ref = bkGetRef_('bk_', token);
  if (!ref) return bkHtml_('Ссылка недействительна', 'Запись уже обработана, истекла или ссылка неверна.');
  const ev = bkCal_().getEventById(ref.ev);
  if (!ev) { bkProps_().deleteProperty('bk_' + token); return bkHtml_('Событие не найдено', 'Слот уже освобождён. Lead ID: ' + bkEsc_(ref.lead)); }
  const i = bkInfo_(ev);
  if (i.d['Status'] !== 'PENDING OWNER') return bkHtml_('Нечего подтверждать', 'Статус записи: ' + bkEsc_(i.d['Status']));
  if (go !== '1') {   // защита от автоматических переходов по ссылке (сканеры почты): нужно нажать кнопку
    const url = BK.WEB_APP + '?action=' + action + '&t=' + token + '&go=1';
    return bkHtml_(action === 'confirm' ? 'Подтвердить запись?' : 'Отклонить запись?', '<pre style="white-space:pre-wrap">' + bkEsc_(bkOwnerSummary_(ev)) + '</pre>' + bkBtn_(url, action === 'confirm' ? '✅ Подтвердить' : '❌ Отклонить'));
  }
  bkProps_().deleteProperty('bk_' + token);
  if (action === 'confirm') {
    bkSetStatus_(ev, 'CONFIRMED', '✅ ');
    bkSetLead_(i.d['Lead ID'], 'Booked', 'Confirmed ' + bkFmt_(i.start, 'yyyy-MM-dd HH:mm'));
    bkSendConfirmation_(ev);
    return bkHtml_('✅ Запись подтверждена', 'Клиенту отправлено подтверждение. Напоминание уйдёт за сутки.<br>' + bkEsc_(i.service + ' — ' + i.name + ', ' + bkFmt_(i.start, 'dd.MM HH:mm')));
  }
  ev.deleteEvent();
  bkProps_().deleteProperty('cu_' + i.d['Cust']);
  bkSetLead_(i.d['Lead ID'], 'Declined by owner', 'Not scheduled');
  bkMailCustomer_(i.email, 'About your booking request — Restore Gleam Detailing',
    'Hi ' + i.name + ',\n\nThank you for your request for ' + i.service + ' on ' + bkDayEn_(i.start) + '. Unfortunately we cannot make that time work.\n' +
    'Please choose another time here: ' + BK.BOOK_URL + '\nor call/text ' + BK.PHONE + ' and we will find a slot together.\n\nRestore Gleam Detailing');
  return bkHtml_('Запись отклонена', 'Слот освобождён, клиенту предложено выбрать другое время.');
}

/** Страница клиента: детали, отмена, перенос. */
function bkManage_(ct) {
  const ref = bkGetRef_('cu_', ct);
  const ev = ref && bkCal_().getEventById(ref.ev);
  if (!ev) return bkHtml_('Booking not found', 'This booking was cancelled or has expired. Book a new time at <a href="' + BK.BOOK_URL + '" target="_top">' + BK.BOOK_URL + '</a> or call ' + BK.PHONE + '.');
  const i = bkInfo_(ev);
  const cutoff = Number(bkSettings_()['Customer cancel cutoff (hours)']) || 12;
  const canChange = i.start.getTime() - Date.now() > cutoff * 3600000;
  const st = { 'CONFIRMED': 'Confirmed', 'PENDING OWNER': 'Requested — waiting for our confirmation', 'PENDING VERIFY': 'Waiting for your email confirmation' }[i.d['Status']] || i.d['Status'];
  let body = '<p><b>' + bkEsc_(i.service) + '</b><br>' + bkEsc_(bkWhenEn_(i.start)) + '<br>' + bkEsc_(i.where) + '<br>Status: ' + bkEsc_(st) + '</p>';
  if (i.d['Status'] === 'PENDING VERIFY') body += bkBtn_(BK.WEB_APP + '?action=verify&k=' + ct, 'Confirm my request');
  if (canChange) {
    body += bkBtn_(BK.BOOK_URL + '?service=' + encodeURIComponent(i.service) + '&r=' + ct, 'Pick a new time') +
      '<p><a href="' + BK.WEB_APP + '?action=cancel&k=' + ct + '" target="_top">Cancel this appointment</a></p>';
  } else {
    body += '<p>Your appointment is less than ' + cutoff + ' hours away. To change it, please call or text ' + BK.PHONE + '.</p>';
  }
  return bkHtml_('Your Restore Gleam booking', body);
}

function bkCustomerCancel_(ct, go) {
  const ref = bkGetRef_('cu_', ct);
  const ev = ref && bkCal_().getEventById(ref.ev);
  if (!ev) return bkHtml_('Already cancelled', 'This booking is no longer active.');
  const i = bkInfo_(ev);
  const cutoff = Number(bkSettings_()['Customer cancel cutoff (hours)']) || 12;
  if (i.start.getTime() - Date.now() <= cutoff * 3600000) return bkHtml_('Please call us', 'Your appointment is less than ' + cutoff + ' hours away. Please call or text ' + BK.PHONE + ' to change it.');
  if (go !== '1') return bkHtml_('Cancel appointment?', '<p>' + bkEsc_(i.service + ' — ' + bkWhenEn_(i.start)) + '</p>' + bkBtn_(BK.WEB_APP + '?action=cancel&k=' + ct + '&go=1', 'Yes, cancel it'));
  ev.deleteEvent();
  bkProps_().deleteProperty('cu_' + ct);
  if (ref.ot) bkProps_().deleteProperty('bk_' + ref.ot);
  bkSetLead_(i.d['Lead ID'], 'Cancelled by customer', 'Not scheduled');
  if (i.d['Status'] !== 'PENDING VERIFY') bkMailOwner_('❌ Клиент отменил запись: ' + i.service + ' — ' + bkFmt_(i.start, 'dd.MM HH:mm'), bkOwnerSummary_(ev) + '\n\nСлот освобождён автоматически.');
  return bkHtml_('Cancelled', 'Your appointment has been cancelled. Whenever you are ready, you can book again at <a href="' + BK.BOOK_URL + '" target="_top">' + BK.BOOK_URL + '</a>.');
}

function bkUnsub_(ct) {
  const ref = bkGetRef_('cu_', ct);
  const ev = ref && bkCal_().getEventById(ref.ev);
  if (ev) ev.setDescription(ev.getDescription().replace(/^Consent: .*$/m, 'Consent: NO'));
  if (ref) { const sheet = getSheet(); const row = bkFindLeadRow_(sheet, ref.lead); if (row > 0) { const c = sheet.getRange(row, 20); c.setValue(String(c.getValue()).replace('Consent: YES', 'Consent: NO') + ' | Unsubscribed'); } }
  return bkHtml_('Unsubscribed', 'You will not receive maintenance reminders from us. Thank you!');
}

/** Каждый час: освобождение просроченных броней, напоминания, отзывы, повторное привлечение, дожим. */
function bookingHourly() {
  const now = new Date();
  const cal = bkCal_();
  const set = bkSettings_();
  if (bkFmt_(now, 'H') === '7') bkOwnerAgenda_(now, cal);
  const verifyH = Number(set['Email verify window (hours)']) || 2;
  const ownerH = Number(set['Owner confirm window (hours)']) || 12;
  cal.getEvents(now, new Date(now.getTime() + 90 * 86400000)).forEach(ev => {
    const desc = ev.getDescription() || '';
    if (desc.indexOf('Lead ID: ') < 0) return;
    const i = bkInfo_(ev);
    const ageH = (now.getTime() - ev.getDateCreated().getTime()) / 3600000;
    const hoursTo = (i.start.getTime() - now.getTime()) / 3600000;
    if (i.d['Status'] === 'PENDING VERIFY' && ageH >= verifyH) {
      ev.deleteEvent(); bkProps_().deleteProperty('cu_' + i.d['Cust']);
      bkSetLead_(i.d['Lead ID'], 'Expired (email not verified)', 'Not scheduled');
      return;
    }
    if (i.d['Status'] === 'PENDING OWNER') {
      if (ageH >= ownerH || hoursTo <= 6) {
        ev.deleteEvent();
        bkSetLead_(i.d['Lead ID'], 'Expired (not confirmed)', 'Not scheduled');
        bkMailCustomer_(i.email, 'About your booking request — Restore Gleam Detailing',
          'Hi ' + i.name + ',\n\nWe are sorry — we could not confirm your requested time for ' + i.service + ' (' + bkWhenEn_(i.start) + ') in time, so it has been released.\n' +
          'Please pick another time here: ' + BK.BOOK_URL + '\nor call/text ' + BK.PHONE + ' and we will fit you in.\n\nRestore Gleam Detailing');
        bkMailOwner_('⌛ Бронь освобождена (не подтверждена вовремя): ' + i.service + ' — ' + i.name, bkOwnerSummary_(ev) + '\n\nКлиенту отправлено предложение выбрать другое время.');
        return;
      }
      if (desc.indexOf('OwnerNudge: sent') < 0 && ageH >= 2) {
        bkMailOwner_('⚠️ Ждёт подтверждения: ' + ev.getTitle(), 'Бронь на ' + bkFmt_(i.start, 'dd.MM HH:mm') + ' освободится через ' + Math.max(1, Math.round(ownerH - ageH)) + ' ч, если её не подтвердить. Ссылки — в письме «🗓 Подтвердите запись».');
        ev.setDescription(desc + '\nOwnerNudge: sent ' + bkFmt_(now, 'yyyy-MM-dd HH:mm'));
      }
      return;
    }
    if (i.d['Status'] === 'CONFIRMED' && hoursTo <= 26 && hoursTo > 2 && desc.indexOf('Reminder24: sent') < 0 && i.email) {
      bkMailCustomer_(i.email, 'Reminder: your detailing appointment ' + bkWhenEn_(i.start),
        'Hi ' + i.name + ',\n\nThis is a friendly reminder about your appointment with Restore Gleam Detailing:\n' + bkWhenEn_(i.start) + '\nWhere: ' + i.where +
        '\n\nPlease remove personal items from the vehicle. Need to change something? Call or text ' + BK.PHONE + (i.d['Cust'] ? ' or use ' + bkManageUrl_(i.d['Cust']) : '') + '.\n\nSee you soon!\nRestore Gleam Detailing');
      ev.setDescription(desc + '\nReminder24: sent ' + bkFmt_(now, 'yyyy-MM-dd HH:mm'));
    }
  });
  // После выполненной записи: просьба об отзыве (через 3 ч после окончания) и повторное привлечение через 90 дней (только с согласием).
  const reviewOn = String(set['Review request']).toUpperCase() === 'YES';
  const remindOn = String(set['Maintenance reminders']).toUpperCase() === 'YES';
  if (reviewOn) cal.getEvents(new Date(now.getTime() - 3 * 86400000), now).forEach(ev => {
    const desc = ev.getDescription() || '';
    const i = bkInfo_(ev);
    if (i.d['Status'] !== 'CONFIRMED' || desc.indexOf('Review: sent') >= 0 || !i.email) return;
    if (now.getTime() - ev.getEndTime().getTime() < 3 * 3600000) return;
    bkMailCustomer_(i.email, 'How did we do? — Restore Gleam Detailing',
      'Hi ' + i.name + ',\n\nThank you for choosing Restore Gleam Detailing for your ' + i.service + '. If you have a minute, a short Google review helps a small local business a lot:\n' +
      BK.REVIEW_URL + '\n\nIf anything was not right, just reply to this email — we want to fix it.\n\nRestore Gleam Detailing · ' + BK.PHONE);
    ev.setDescription(desc + '\nReview: sent ' + bkFmt_(now, 'yyyy-MM-dd HH:mm'));
    bkSetLead_(i.d['Lead ID'], 'Completed (review requested)', '');
  });
  if (remindOn && bkFmt_(now, 'H') === '10') cal.getEvents(new Date(now.getTime() - 93 * 86400000), new Date(now.getTime() - 89 * 86400000)).forEach(ev => {
    const desc = ev.getDescription() || '';
    const i = bkInfo_(ev);
    if (i.d['Status'] !== 'CONFIRMED' || i.d['Consent'] !== 'YES' || desc.indexOf('Maintenance: sent') >= 0 || !i.email) return;
    bkMailCustomer_(i.email, 'Time for a refresh? — Restore Gleam Detailing',
      'Hi ' + i.name + ',\n\nIt has been about three months since your ' + i.service + '. If your vehicle could use a refresh, you can pick an open time here:\n' + BK.BOOK_URL +
      '\n\nWe come to your home or office in Chicago and the North Shore.\n\nRestore Gleam Detailing · ' + BK.PHONE +
      '\n\nDon\'t want these reminders? ' + BK.WEB_APP + '?action=unsub&k=' + i.d['Cust']);
    ev.setDescription(desc + '\nMaintenance: sent ' + bkFmt_(now, 'yyyy-MM-dd'));
  });
  if (String(set['Follow-up emails']).toUpperCase() === 'YES') bkFollowUps_(now);
}


/** Дожим: тем, кто оставил заявку с email, но не записался — максимум 2 вежливых письма со ссылкой на запись. */
function bkFollowUps_(now) {
  const sheet = getSheet();
  const v = sheet.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) {
    const r = v[i];
    const id = String(r[0]), name = String(r[3]), email = String(r[5]).trim(), notes = String(r[10]) + ' ' + String(r[19]);
    const status = String(r[13]), appt = String(r[14]), fu = String(r[16]);
    if (!email || !/@/.test(email) || BK.SKIP_IDS.indexOf(id) >= 0) continue;
    if (/TEST/i.test(name + ' ' + notes) || /STOP|no follow/i.test(String(r[19]))) continue;
    if (status !== 'New' || !/Not scheduled/i.test(appt)) continue;
    const received = r[1] instanceof Date ? r[1] : new Date(String(r[1]).replace(' ', 'T'));
    if (isNaN(received)) continue;
    const ageH = (now.getTime() - received.getTime()) / 3600000;
    if (ageH > 14 * 24) continue;
    let send = 0;
    if ((fu === 'Pending' || fu === '') && ageH >= 24) send = 1;
    else if (/^Email 1 sent/.test(fu) && ageH >= 96) send = 2;
    if (!send) continue;
    const first = name.split(' ')[0];
    const svc = String(r[8]) || 'detailing';
    const body = send === 1
      ? 'Hi ' + first + ',\n\nThanks again for reaching out about ' + svc + '. If you would like to lock in a time, you can pick an open slot here in about a minute:\n' + BK.BOOK_URL +
        '\n\nIf you have a few photos of the vehicle, reply with them and we will take a look. Questions? Call or text ' + BK.PHONE + '.\n\nRestore Gleam Detailing\n(Reply "stop" and we will not follow up again.)'
      : 'Hi ' + first + ',\n\nJust checking in one last time about your ' + svc + ' request. Open times for the next few weeks are here:\n' + BK.BOOK_URL +
        '\n\nIf now is not a good time, no problem at all — this is our last note.\n\nRestore Gleam Detailing · ' + BK.PHONE;
    bkMailCustomer_(email, send === 1 ? 'Your ' + svc + ' request — pick a time' : 'Still interested in ' + svc + '?', body);
    sheet.getRange(i + 1, 17).setValue('Email ' + send + ' sent ' + bkFmt_(now, 'yyyy-MM-dd'));
  }
}

/** В 7:00 — план дня владельцу: записи на сегодня и неподтверждённые брони. */
function bkOwnerAgenda_(now, cal) {
  const dayStart = bkParse_(bkFmt_(now, 'yyyy-MM-dd') + ' 00:00');
  const today = cal.getEvents(dayStart, new Date(dayStart.getTime() + 86400000)).filter(e => (e.getDescription() || '').indexOf('Lead ID: ') >= 0);
  const pending = cal.getEvents(now, new Date(now.getTime() + 30 * 86400000)).filter(e => /Status: PENDING OWNER/.test(e.getDescription() || ''));
  if (!today.length && !pending.length) return;
  const line = e => { const d = bkParseDesc_(e.getDescription()); return bkFmt_(e.getStartTime(), 'dd.MM HH:mm') + ' — ' + e.getTitle() + '\n   ' + (d['Phone'] || '') + ' · ' + (d['Address / ZIP'] || '') + ' · ' + (d['Vehicle'] || ''); };
  MailApp.sendEmail({ to: CONFIG.OWNER_COPY_EMAIL, subject: '📋 Restore Gleam: сегодня ' + today.length + ' записей, ждут подтверждения ' + pending.length,
    body: 'СЕГОДНЯ:\n' + (today.map(line).join('\n') || '—') + '\n\nЖДУТ ВАШЕГО ПОДТВЕРЖДЕНИЯ (ссылки — в письмах «🗓 Подтвердите запись»):\n' + (pending.map(line).join('\n') || '—') });
}
