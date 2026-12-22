-- Step 10: departments for the profiles that had none (they showed under Other).
-- Nothing else changes.

-- 1. Five people who weren't on the team list
insert into public.people (email, full_name, department, office) values
  ('giacomo@twigeo.com', 'Giacomo Ferrara', 'GM', 'Sweden'),
  ('hewei@twigeo.com', 'Hewei Zhang', 'GM', 'Sweden'),
  ('oliver@twigeo.com', 'Oliver Brown', 'GM', 'Sweden'),
  ('simonakostadinova@twigeo.com', 'Simona Kostadinova', 'GM', 'Bulgaria'),
  ('kait@twigeo.com', 'Kait Lippe', 'Creative', 'US')
on conflict (email) do update
  set full_name = excluded.full_name, department = excluded.department, office = excluded.office;

-- 2. Every profile without a department, by its name on the dashboard
update public.players p
   set department = v.department
  from (values
    ('Anna', 'GM'),
    ('Giacomo', 'GM'),
    ('greg', 'Analytics'),
    ('Hewei', 'GM'),
    ('Ingrid', 'Creative'),
    ('Kait', 'Creative'),
    ('Lubo', 'Creative'),
    ('Oliver', 'GM'),
    ('Rikard', 'Business'),
    ('Simona D', 'Creative'),
    ('Simona K', 'GM'),
    ('Simona Kostadinova', 'GM'),
    ('Slavena', 'GM'),
    ('Valentino', 'Creative'),
    ('Xiu', 'Analytics')
  ) as v(name, department)
 where trim(p.name) = v.name
   and p.department is null;

-- Check: nobody should be left under (none)
select coalesce(department, '(none)') as department, string_agg(name, ', ' order by name) as people
  from public.players group by 1 order by 1;
