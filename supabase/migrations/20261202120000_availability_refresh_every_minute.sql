-- availability-refresh: run every minute with short runs, instead of one long run every
-- 5 minutes. On the hosted project a long background run was cut off after about 18 s,
-- so most pairs were never saved. Each run now does one or two pairs (see handler.ts).
set role postgres;
select cron.alter_job(
  job_id := (select jobid from cron.job where jobname = 'availability-refresh'),
  schedule := '* * * * *'
);
reset role;
