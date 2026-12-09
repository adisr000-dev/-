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
