-- Step 10: five people who signed up but weren't on the team list, so they showed without a department.
-- Adds them to the list and puts the department on their profiles. Nothing else changes.
insert into public.people (email, full_name, department, office) values
  ('giacomo@twigeo.com', 'Giacomo Ferrara', 'Marketing', 'Sweden'),
  ('hewei@twigeo.com', 'Hewei Zhang', 'Marketing', 'Sweden'),
  ('oliver@twigeo.com', 'Oliver Brown', 'Marketing', 'Sweden'),
  ('simonakostadinova@twigeo.com', 'Simona Kostadinova', 'Marketing', 'Bulgaria'),
  ('kait@twigeo.com', 'Kait Lippe', 'Creative', 'US')
on conflict (email) do update
  set full_name = excluded.full_name, department = excluded.department, office = excluded.office;

-- Their profiles: by login email, or by name for a profile that has no email yet
update public.players p
   set department = r.department
  from public.people r
 where r.email in ('giacomo@twigeo.com', 'hewei@twigeo.com', 'oliver@twigeo.com', 'simonakostadinova@twigeo.com', 'kait@twigeo.com')
   and (lower(p.email) = r.email
        or (p.email is null and lower(p.name) in (lower(split_part(r.full_name, ' ', 1)), lower(r.full_name), lower(split_part(r.full_name, ' ', 1) || ' ' || left(split_part(r.full_name, ' ', 2), 1)))));

-- Check: all five should show their department
select p.name, p.office, p.department, p.email
  from public.players p
 where lower(p.email) in ('giacomo@twigeo.com', 'hewei@twigeo.com', 'oliver@twigeo.com', 'simonakostadinova@twigeo.com', 'kait@twigeo.com')
    or p.name in ('Giacomo', 'Hewei', 'Oliver', 'Simona K', 'Kait')
 order by p.name;
