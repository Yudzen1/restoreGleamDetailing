

// ===================== ОНЛАЙН-ЗАПИСЬ · ЦЕНЫ · ПОДТВЕРЖДЕНИЯ · НАПОМИНАНИЯ · ДОЖИМ =====================
// Клиент выбирает свободное окно на restoregleam.vip/book.html -> слот сразу блокируется в Google Календаре
// (двойная запись невозможна: проверка под LockService) -> владелец получает письмо с кнопками
// «Подтвердить / Отклонить» -> клиент получает подтверждение и напоминание за сутки.
// Цены и часы работы владелец меняет во вкладках «Prices» и «Booking Settings» CRM-таблицы.
const BK = {
  WEB_APP: 'https://script.google.com/macros/s/AKfycbxhT55oiZDuvLfCWeIitxBlU5D1R8RikS0BjmEisOTlco4TuhTInvGxKmkSM90qqKmw0w/exec',
  BOOK_URL: 'https://restoregleam.vip/book.html',
  PHONE: '(847) 964-3474',
  REPLY_TO: 'restoregleamdetailing@gmail.com',
  PRICES_TAB: 'Prices',
  SETTINGS_TAB: 'Booking Settings',
  SKIP_IDS: ['RG-20261114-001']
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
  ['Auto-confirm', 'NO', 'YES = подтверждать автоматически, NO = ждать кнопку владельца'],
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
  return HtmlService.createHtmlOutput('<meta name="viewport" content="width=device-width,initial-scale=1"><div style="font-family:Arial,sans-serif;max-width:560px;margin:40px auto;padding:0 16px"><h2>' + bkEsc_(title) + '</h2><p>' + body + '</p></div>').setTitle(title);
}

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
  if (p.action === 'confirm' || p.action === 'decline') return bkOwnerAction_(p.action, p.t);
  return null;
}

/** Создание брони (вызывается из doPost, когда action = 'book'). */
function bkBook_(data) {
  const c = v => (typeof clean === 'function' ? clean(v, 300) : String(v || '').slice(0, 300));
  const b = {
    name: c(data.name), phone: c(data.phone), email: c(data.email), vehicle: c(data.vehicle),
    size: c(data.size), condition: c(data.condition), service: c(data.service), zip: c(data.zip),
    address: c(data.address), notes: c(data.notes), date: c(data.date), time: c(data.time), source: c(data.source) || 'Website booking'
  };
  if (data.company) return bkJson_({ status: 'ok' });
  if (!b.name || !b.phone || !b.email || !b.service || !b.date || !b.time || !b.zip) {
    return bkJson_({ status: 'error', message: 'Please fill in name, phone, email, ZIP, service, date and time.' });
  }
  if (!/^\S+@\S+\.\S+$/.test(b.email)) return bkJson_({ status: 'error', message: 'Please enter a valid email so we can send your confirmation.' });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return bkJson_({ status: 'error', message: 'Busy, please try again in a moment.' });
  try {
    const avail = bkAvailability_(b.service);
    if (!(avail.days[b.date] || []).includes(b.time)) {
      return bkJson_({ status: 'taken', message: 'Sorry, that time was just taken. Please pick another slot.', days: avail.days });
    }
    const set = bkSettings_();
    const auto = String(set['Auto-confirm']).toUpperCase() === 'YES';
    const start = bkParse_(b.date + ' ' + b.time);
    const end = new Date(start.getTime() + avail.durationHours * 3600000);
    const est = bkEstimate_(b.service, b.size, b.condition);
    const sheet = getSheet();
    const leadId = nextLeadId(sheet);
    const token = Utilities.getUuid().replace(/-/g, '');
    const when = bkWhenEn_(start);
    const title = (auto ? '✅ ' : '⏳ HOLD ') + b.service + ' — ' + b.name;
    const desc = ['Lead ID: ' + leadId, 'Status: ' + (auto ? 'CONFIRMED' : 'PENDING OWNER'), 'Token: ' + token,
      'Phone: ' + b.phone, 'Email: ' + b.email, 'Vehicle: ' + b.vehicle + ' (' + b.size + ')', 'Condition: ' + b.condition,
      'Address / ZIP: ' + b.address + ' ' + b.zip, 'Estimate: ' + (est ? '$' + est.amount : 'not set — owner to price'), 'Notes: ' + b.notes].join('\n');
    const ev = bkCal_().createEvent(title, start, end, { description: desc, location: (b.address + ' ' + b.zip).trim() });
    PropertiesService.getScriptProperties().setProperty('bk_' + token, JSON.stringify({ ev: ev.getId(), lead: leadId }));
    sheet.appendRow([
      leadId, now(), b.source, b.name, b.phone, b.email, 'Booking page', b.vehicle + (b.size ? ' (' + b.size + ')' : ''),
      b.service, b.zip, ['Condition: ' + b.condition, 'Address: ' + b.address, b.notes].filter(Boolean).join(' | '), '',
      est ? est.amount : '', auto ? 'Booked' : 'Booking requested', (auto ? 'Confirmed ' : 'Pending owner ') + b.date + ' ' + b.time,
      '', 'n/a', '', '', 'Calendar event: ' + ev.getId()
    ]);
    if (auto) bkSendConfirmation_(b, start, est);
    else bkSendReceived_(b, start);
    bkNotifyOwnerBooking_(b, leadId, start, est, token, auto);
    return bkJson_({ status: 'ok', leadId: leadId, confirmed: auto, when: when });
  } finally {
    lock.releaseLock();
  }
}

function bkMailCustomer_(to, subject, body) {
  MailApp.sendEmail({ to: to, subject: subject, body: body, name: 'Restore Gleam Detailing', replyTo: BK.REPLY_TO });
}

function bkSendReceived_(b, start) {
  bkMailCustomer_(b.email, 'We received your booking request — Restore Gleam Detailing',
    'Hi ' + b.name + ',\n\nThanks for choosing Restore Gleam Detailing. We received your request for ' + b.service +
    ' on ' + bkWhenEn_(start) + '. This time is held for you.\n\n' +
    'We will review your vehicle details and send a confirmation shortly. If you have photos of the areas that need attention, just reply to this email with them.\n\n' +
    'Questions? Call or text ' + BK.PHONE + '.\n\nRestore Gleam Detailing\nMobile detailing in Chicago & the North Shore');
}

function bkSendConfirmation_(b, start, est) {
  bkMailCustomer_(b.email, 'Confirmed: ' + b.service + ' on ' + bkWhenEn_(start) + ' — Restore Gleam Detailing',
    'Hi ' + b.name + ',\n\nYour appointment is confirmed.\n\nService: ' + b.service + '\nVehicle: ' + b.vehicle +
    '\nWhen: ' + bkWhenEn_(start) + '\nWhere: ' + (b.address + ' ' + b.zip).trim() +
    (est ? '\nEstimated price: $' + est.amount + ' (final price is confirmed after we see the vehicle)' : '') +
    '\n\nPlease remove personal items from the vehicle before we arrive. We will send a reminder the day before.\n' +
    'Need to reschedule? Call or text ' + BK.PHONE + ' or reply to this email.\n\nRestore Gleam Detailing');
}

function bkNotifyOwnerBooking_(b, leadId, start, est, token, auto) {
  const to = [CONFIG.NOTIFY_EMAIL, CONFIG.OWNER_COPY_EMAIL].filter(Boolean).join(',');
  const yes = BK.WEB_APP + '?action=confirm&t=' + token;
  const no = BK.WEB_APP + '?action=decline&t=' + token;
  const body = (auto ? 'Запись подтверждена автоматически.' : 'Новая запись ждёт подтверждения. Время уже заблокировано в календаре.') + '\n\n' +
    'Клиент: ' + b.name + '\nТелефон: ' + b.phone + '\nEmail: ' + b.email + '\nУслуга: ' + b.service +
    '\nАвто: ' + b.vehicle + ' (' + b.size + ')\nСостояние: ' + b.condition + '\nАдрес/ZIP: ' + b.address + ' ' + b.zip +
    '\nКогда: ' + bkFmt_(start, 'dd.MM.yyyy HH:mm') + '\nОценка по прайсу: ' + (est ? '$' + est.amount : 'цена в прайсе не заполнена') +
    '\nКомментарий: ' + b.notes + '\nLead ID: ' + leadId +
    (auto ? '' : '\n\n✅ ПОДТВЕРДИТЬ (клиенту уйдёт подтверждение):\n' + yes + '\n\n❌ ОТКЛОНИТЬ (слот освободится, клиенту уйдёт просьба выбрать другое время):\n' + no);
  MailApp.sendEmail({ to: to, subject: (auto ? '✅ Новая запись: ' : '🗓 Подтвердите запись: ') + b.service + ' — ' + bkFmt_(start, 'dd.MM HH:mm') + ' — ' + b.name, body: body });
}

function bkFindLeadRow_(sheet, leadId) {
  const ids = sheet.getRange(1, 1, sheet.getLastRow(), 1).getValues();
  for (let i = 1; i < ids.length; i++) if (String(ids[i][0]) === leadId) return i + 1;
  return -1;
}

function bkParseDesc_(desc) {
  const o = {};
  String(desc || '').split('\n').forEach(l => { const i = l.indexOf(': '); if (i > 0) o[l.slice(0, i)] = l.slice(i + 2); });
  return o;
}

function bkOwnerAction_(action, token) {
  const raw = token && PropertiesService.getScriptProperties().getProperty('bk_' + token);
  if (!raw) return bkHtml_('Ссылка не найдена', 'Эта запись уже обработана или ссылка неверна.');
  const ref = JSON.parse(raw);
  const ev = bkCal_().getEventById(ref.ev);
  const sheet = getSheet();
  const row = bkFindLeadRow_(sheet, ref.lead);
  if (!ev) return bkHtml_('Событие не найдено', 'Событие в календаре удалено. Lead ID: ' + bkEsc_(ref.lead));
  const d = bkParseDesc_(ev.getDescription());
  const b = { name: ev.getTitle().split(' — ').slice(1).join(' — '), email: d['Email'], service: ev.getTitle().replace(/^(⏳ HOLD |✅ )/, '').split(' — ')[0],
    vehicle: d['Vehicle'], address: d['Address / ZIP'] || '', zip: '' };
  const start = ev.getStartTime();
  if (action === 'confirm') {
    if (d['Status'] === 'CONFIRMED') return bkHtml_('Уже подтверждено', bkEsc_(ev.getTitle()));
    ev.setTitle('✅ ' + b.service + ' — ' + b.name);
    ev.setDescription(ev.getDescription().replace('Status: PENDING OWNER', 'Status: CONFIRMED'));
    if (row > 0) { sheet.getRange(row, 14).setValue('Booked'); sheet.getRange(row, 15).setValue('Confirmed ' + bkFmt_(start, 'yyyy-MM-dd HH:mm')); }
    const est = d['Estimate'] && /^\$\d/.test(d['Estimate']) ? { amount: d['Estimate'].slice(1) } : null;
    bkSendConfirmation_(b, start, est);
    return bkHtml_('✅ Запись подтверждена', 'Клиенту отправлено подтверждение. Напоминание уйдёт за сутки.<br>' + bkEsc_(b.service + ' — ' + b.name + ', ' + bkFmt_(start, 'dd.MM HH:mm')));
  }
  ev.deleteEvent();
  PropertiesService.getScriptProperties().deleteProperty('bk_' + token);
  if (row > 0) { sheet.getRange(row, 14).setValue('Declined by owner'); sheet.getRange(row, 15).setValue('Not scheduled'); }
  bkMailCustomer_(b.email, 'About your booking request — Restore Gleam Detailing',
    'Hi ' + b.name + ',\n\nThank you for your request for ' + b.service + ' on ' + bkDayEn_(start) + '. Unfortunately we cannot make that time work.\n' +
    'Please choose another time here: ' + BK.BOOK_URL + '\nor call/text ' + BK.PHONE + ' and we will find a slot together.\n\nRestore Gleam Detailing');
  return bkHtml_('Запись отклонена', 'Слот освобождён, клиенту предложено выбрать другое время.');
}

/** Каждый час: напоминания клиентам, повторные напоминания владельцу, дожим незавершённых заявок. */
function bookingHourly() {
  const now = new Date();
  const cal = bkCal_();
  if (bkFmt_(now, 'H') === '7') bkOwnerAgenda_(now, cal);
  const evs = cal.getEvents(now, new Date(now.getTime() + 2 * 86400000));
  evs.forEach(ev => {
    const desc = ev.getDescription() || '';
    if (desc.indexOf('Lead ID: ') < 0) return;
    const d = bkParseDesc_(desc);
    const hoursTo = (ev.getStartTime().getTime() - now.getTime()) / 3600000;
    if (d['Status'] === 'CONFIRMED' && hoursTo <= 26 && hoursTo > 2 && desc.indexOf('Reminder24: sent') < 0 && d['Email']) {
      const name = ev.getTitle().split(' — ').slice(1).join(' — ');
      bkMailCustomer_(d['Email'], 'Reminder: your detailing appointment ' + bkWhenEn_(ev.getStartTime()),
        'Hi ' + name + ',\n\nThis is a friendly reminder about your appointment with Restore Gleam Detailing:\n' +
        bkWhenEn_(ev.getStartTime()) + '\nWhere: ' + (d['Address / ZIP'] || '') +
        '\n\nPlease remove personal items from the vehicle. Need to change the time? Call or text ' + BK.PHONE + '.\n\nSee you soon!\nRestore Gleam Detailing');
      ev.setDescription(desc + '\nReminder24: sent ' + bkFmt_(now, 'yyyy-MM-dd HH:mm'));
    }
    if (d['Status'] === 'PENDING OWNER' && desc.indexOf('OwnerNudge: sent') < 0) {
      MailApp.sendEmail({ to: CONFIG.OWNER_COPY_EMAIL, subject: '⚠️ Неподтверждённая запись скоро: ' + ev.getTitle(),
        body: 'Запись на ' + bkFmt_(ev.getStartTime(), 'dd.MM.yyyy HH:mm') + ' всё ещё не подтверждена. Ссылки «Подтвердить / Отклонить» — в письме «🗓 Подтвердите запись». Lead ID: ' + d['Lead ID'] });
      ev.setDescription(desc + '\nOwnerNudge: sent ' + bkFmt_(now, 'yyyy-MM-dd HH:mm'));
    }
  });
  if (String(bkSettings_()['Follow-up emails']).toUpperCase() === 'YES') bkFollowUps_(now);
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
