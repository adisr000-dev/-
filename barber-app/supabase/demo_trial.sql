-- עסק הדמו (לבודקים של אפל וגוגל): תקופת ניסיון של 90 יום,
-- כדי שבתפריט יופיע "המנוי שלי" עם המסלולים וכפתורי הרכישה.
-- להריץ פעם אחת ב-Supabase SQL Editor, אחרי 024 ו-025. אפשר להריץ שוב בלי נזק.
update public.shops s
   set plan = 'trial', trial_ends_at = now() + interval '90 days', paid_until = null
  from auth.users u
 where u.id = s.owner_id and u.email = 'demo@torim.app'
returning s.name, s.slug, s.plan, s.trial_ends_at;
