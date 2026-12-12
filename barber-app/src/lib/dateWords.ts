// תרגום מילים בודדות בתוך תאריך — רק בהקשר של תאריך, כדי לא לתרגם שמות (שני, מאי...):
//   חודש: אחרי מספר יום או לפני שנה ("8 מאי 2026")   יום בשבוע: אחרי "יום" או לפני תאריך ("שני 15.12")
const MONTHS = new Set(['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר']);
const WEEKDAYS = new Set(['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']);
export function dateWords(core: string, dict: Record<string, string>): string {
  const t = core.split(' ');
  return t.map((w, i) => {
    const prev = t[i - 1] ?? '';
    const next = t[i + 1] ?? '';
    const bare = w.replace(/[,.]$/, '');
    const tail = w.slice(bare.length);
    if (MONTHS.has(bare) && (/^\d{1,2}$/.test(prev) || /^\d{4}/.test(next)) && dict[bare]) return dict[bare] + tail;
    if (WEEKDAYS.has(bare) && (prev === 'יום' || /^\d{1,2}[./]\d{1,2}/.test(next)) && dict[bare]) return dict[bare] + tail;
    if (w === 'יום' && WEEKDAYS.has(next.replace(/[,.]$/, ''))) return '';
    return w;
  }).filter((w, i, a) => w !== '' || a.length === 1).join(' ');
}
