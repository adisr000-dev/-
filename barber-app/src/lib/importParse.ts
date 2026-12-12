// קריאת רשימות לייבוא: מדביקים מ-Excel (טאבים) או מקובץ CSV (פסיקים / נקודה-פסיק).
// השורה הראשונה יכולה להיות כותרות (שם, טלפון, תאריך, שעה...). בלי כותרות — מנחשים לפי התוכן.

export type ImportCustomer = { name: string; phone: string; note: string };
export type ImportAppointment = { date: string; time: string; name: string; phone: string; service: string; staff: string; minutes: string };

function splitRows(text: string): string[][] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim() !== '');
  if (!lines.length) return [];
  const first = lines[0];
  const delim = first.includes('\t') ? '\t'
    : (first.split(';').length > first.split(',').length ? ';' : ',');
  return lines.map((line) => {
    const out: string[] = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"' && cur.trim() === '') { q = true; cur = ''; }
      else if (ch === delim) { out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  });
}

const HEAD: Record<string, RegExp> = {
  name: /^(שם|שם מלא|שם הלקוח|לקוח|name|full ?name|customer)$/i,
  first: /^(שם פרטי|first ?name)$/i,
  last: /^(שם משפחה|last ?name)$/i,
  phone: /(טלפון|נייד|פלאפון|סלולרי|phone|mobile|tel)/i,
  note: /(הערה|הערות|note|notes|comment)/i,
  date: /^(תאריך|יום|date|day)$/i,
  time: /^(שעה|שעת התחלה|התחלה|time|start|hour)$/i,
  datetime: /(תאריך ושעה|מועד|date ?time|starts?_?at)/i,
  service: /(שירות|טיפול|service|treatment)/i,
  staff: /(צוות|ספר|עובד|מטפל|איש צוות|staff|employee|barber)/i,
  minutes: /(דקות|משך|minutes|duration)/i,
};

function headerMap(row: string[]): Record<string, number> | null {
  const m: Record<string, number> = {};
  row.forEach((cell, i) => {
    const c = cell.replace(/[*:]/g, '').trim();
    for (const [k, re] of Object.entries(HEAD)) if (m[k] === undefined && re.test(c)) { m[k] = i; break; }
  });
  return Object.keys(m).length >= 2 ? m : null;
}

const PHONE_RE = /^[+\d][\d\s\-()]{7,}$/;
export const cleanPhone = (p: string) => {
  let d = p.replace(/\D/g, '');
  if (d.startsWith('972')) d = '0' + d.slice(3);
  if (/^5\d{8}$/.test(d)) d = '0' + d;
  return d;
};

/** 15/12/2026, 15.12.26, 2026-12-15 → 2026-12-15 */
export function normDate(s: string): string {
  const t = s.trim();
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return '';
}

/** 9:05, 09:05:00 → 09:05 */
export function normTime(s: string): string {
  const m = s.trim().match(/(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
}

export function parseCustomers(text: string): ImportCustomer[] {
  const rows = splitRows(text);
  if (!rows.length) return [];
  const h = headerMap(rows[0]);
  const body = h ? rows.slice(1) : rows;
  return body.map((r) => {
    if (h) {
      const full = h.name !== undefined ? r[h.name] ?? '' : [r[h.first ?? -1], r[h.last ?? -1]].filter(Boolean).join(' ');
      return { name: full.trim(), phone: cleanPhone(r[h.phone ?? -1] ?? ''), note: (r[h.note ?? -1] ?? '').trim() };
    }
    // בלי כותרות: העמודה שנראית כמו טלפון = טלפון, הראשונה מהשאר = שם
    const pi = r.findIndex((c) => PHONE_RE.test(c) && cleanPhone(c).length >= 9);
    const rest = r.filter((_, i) => i !== pi && r[i] !== '');
    return { name: (rest[0] ?? '').trim(), phone: pi >= 0 ? cleanPhone(r[pi]) : '', note: (rest[1] ?? '').trim() };
  }).filter((c) => c.name || c.phone);
}

export function parseAppointments(text: string): ImportAppointment[] {
  const rows = splitRows(text);
  if (rows.length < 2) return [];
  const h = headerMap(rows[0]);
  if (!h) return [];
  const get = (r: string[], k: string) => (h[k] === undefined ? '' : (r[h[k]] ?? '').trim());
  return rows.slice(1).map((r) => {
    const dt = get(r, 'datetime');
    const dateCell = get(r, 'date') || dt;
    const timeCell = get(r, 'time') || (dt.includes(' ') ? dt.split(/\s+/).slice(1).join(' ') : '') || (dateCell.includes(' ') ? dateCell.split(/\s+/)[1] : '');
    const name = get(r, 'name') || [get(r, 'first'), get(r, 'last')].filter(Boolean).join(' ');
    return {
      date: normDate(dateCell), time: normTime(timeCell), name, phone: cleanPhone(get(r, 'phone')),
      service: get(r, 'service'), staff: get(r, 'staff'), minutes: get(r, 'minutes').replace(/\D/g, ''),
    };
  }).filter((a) => a.date || a.name);
}

// ---------- קובץ אנשי קשר (vCard / ‎.vcf) ----------
// מייצאים מאנשי הקשר באנדרואיד, מ-iCloud או מ-Google Contacts. כל איש קשר = BEGIN:VCARD ... END:VCARD

export const isVCard = (text: string) => /BEGIN:VCARD/i.test(text);

// Quoted-Printable (ייצוא ישן של אנדרואיד מקודד עברית כך: =D7=93=D7=A0...)
function decodeQP(s: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '=' && /^[0-9A-F]{2}$/i.test(s.slice(i + 1, i + 3))) { bytes.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; }
    else bytes.push(s.charCodeAt(i) & 0xff);
  }
  try { return new TextDecoder('utf-8').decode(new Uint8Array(bytes)); } catch { return s; }
}

const unescape = (s: string) => s.replace(/\\n/gi, ' ').replace(/\\([,;:\\])/g, '$1').trim();

function joinQP(text: string): string {
  const out: string[] = [];
  let qp = false;
  for (const line of text.split('\n')) {
    if (qp) out[out.length - 1] = out[out.length - 1].slice(0, -1) + line;
    else { out.push(line); }
    const cur = out[out.length - 1];
    const head = cur.slice(0, Math.max(0, cur.indexOf(':')));
    qp = /ENCODING=QUOTED-PRINTABLE/i.test(head) && cur.endsWith('=');
  }
  return out.join('\n');
}

export function parseVCard(text: string): ImportCustomer[] {
  // מחברים שורות מקופלות: שורה שמתחילה ברווח ממשיכה את הקודמת; ב-QP שורה שנגמרת ב-= ממשיכה
  // (רק בשדה שמסומן QUOTED-PRINTABLE — אחרת "=" בסוף שורה הוא חלק מהערך, למשל ריפוד של תמונה "==")
  const raw = joinQP(text.replace(/\r\n?/g, '\n')).replace(/\n[ \t]/g, '');
  const out: ImportCustomer[] = [];
  for (const card of raw.split(/BEGIN:VCARD/i).slice(1)) {
    let fn = '';
    let n = '';
    let org = '';
    let note = '';
    const tels: { v: string; cell: boolean }[] = [];
    for (const line of card.split('\n')) {
      const i = line.indexOf(':');
      if (i < 0) continue;
      const head = line.slice(0, i);
      let val = line.slice(i + 1);
      const key = head.split(';')[0].replace(/^item\d+\./i, '').toUpperCase();
      if (/ENCODING=QUOTED-PRINTABLE/i.test(head)) val = decodeQP(val);
      if (key === 'FN') fn = unescape(val);
      else if (key === 'N') n = val.split(';').slice(0, 2).reverse().map(unescape).filter(Boolean).join(' ');
      else if (key === 'ORG') org = unescape(val.split(';')[0]);
      else if (key === 'NOTE') note = unescape(val).slice(0, 200);
      else if (key === 'TEL') tels.push({ v: val.replace(/^tel:/i, ''), cell: /CELL|MOBILE|iPhone/i.test(head) });
    }
    // עדיפות לנייד ישראלי
    const phones = tels.map((t) => ({ ...t, p: cleanPhone(t.v) })).filter((t) => t.p.length >= 9);
    const best = phones.find((t) => /^05\d{8}$/.test(t.p)) ?? phones.find((t) => t.cell) ?? phones[0];
    const name = fn || n || org;
    if (!best && !name) continue;
    out.push({ name, phone: best?.p ?? '', note });
  }
  return out;
}

/** לקוחות מכל סוג קובץ: vCard או טבלה (Excel / CSV) */
export const parseAnyCustomers = (text: string) => (isVCard(text) ? parseVCard(text) : parseCustomers(text));
