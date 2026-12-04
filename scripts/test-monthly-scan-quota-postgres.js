#!/usr/bin/env node
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawnSync, spawn } = require('node:child_process');
const db = process.env.SUPABASE_DB_URL;
assert.equal(process.env.ROLESIFT_DISPOSABLE_DB, '1');
assert.ok(db && ['127.0.0.1','localhost'].includes(new URL(db).hostname));
const psql = process.env.PSQL_BIN || 'psql';
const args = ['-X','-q','-A','-t','-v','ON_ERROR_STOP=1',`--dbname=${db}`];
const user = randomUUID(), legacy = randomUUID(), free = randomUUID();
const source = 'analyze-job:monthly-scans';
function sql(query, fail = false) { const r=spawnSync(psql,[...args,'-c',query],{encoding:'utf8',timeout:30000}); if(!fail) assert.equal(r.status,0,r.stderr); return fail?r:r.stdout.trim(); }
function parallelSql(query) { return new Promise((resolve,reject)=>{const c=spawn(psql,[...args,'-c',query]);let stdout='',stderr='';c.stdout.on('data',x=>stdout+=x);c.stderr.on('data',x=>stderr+=x);c.on('error',reject);c.on('close',status=>resolve({status,stdout:stdout.trim(),stderr}));}); }
const reserve = (request, type='quick', cost=2, who=user, allowance=100, src=source) => `select event_id from public.reserve_scan_work('${who}','${type}',${cost},${allowance},'week',null,'${src}','${request}','fp_${request}');`;
const quota = () => JSON.parse(sql(`select row_to_json(q) from public.get_monthly_scan_quota('${user}') q;`));
const sync = (start="now()-interval '1 day'", end="now()+interval '29 days'", status='active', review='null') => `select public.sync_stripe_subscription_entitlement_v3('${user}','cus_monthly','sub_monthly','${status}','pro','${status==='active'?'pro':'free'}',${end},${review},${start},'pro_200_monthly');`;
function complete(id, request, type='quick', cost=2) {
 return `select idempotency_state from public.complete_scan_credit_reservation('${user}','${id}',jsonb_build_object('user_id','${user}','scan_type','${type}','job_fingerprint',md5('${request}'),'job_description_hash',repeat(md5('desc_${request}'),2),'cv_fingerprint','none','description_state','manual_paste','scan_quality','manual_paste','result_json',jsonb_build_object('summary','local fixture'),'credits_charged',${cost},'expires_at',now()+interval '1 day'),'test-monthly','${request}','fp_${request}');`;
}
async function main() {
 sql(`insert into auth.users(id) values('${user}'),('${legacy}'),('${free}');`);
 try {
  sql(sync()); assert.equal(quota().scans_remaining,200);
  const failed = sql(reserve('invalid_result'));
  assert.notEqual(sql(complete(failed,'invalid_result').replace("'manual_paste','scan_quality','manual_paste'", "'invalid','scan_quality','invalid'"), true).status, 0);
  assert.equal(quota().scans_used, 0);
  sql(`select * from public.refund_scan_credit_reservation('${user}','${failed}','result validation failure',null);`);
  assert.equal(quota().scans_remaining, 200);
  const stale = sql(reserve('stale_request'));
  sql(`update public.scan_credit_events set created_at=now()-interval '3 minutes' where id='${stale}';
    select * from public.recover_stale_scan_credit_reservations('${user}',120);`);
  assert.equal(quota().scans_remaining, 200);
  assert.equal(quota().scans_used, 0);
  console.log('PASS failed result writes roll back, refunds and stale recovery release quota');
  // Hold fixed boundaries while delivering repeated billing events.
  const initial=quota();
  sql(`do $$ declare r record; i integer; t text; c integer; req text; begin for i in 1..199 loop
   t:=case i%3 when 1 then 'quick' when 2 then 'full' else 'deep' end;
   c:=case t when 'quick' then 2 when 'full' then 5 else 10 end; req:='bulk_'||i;
   select * into r from public.reserve_scan_work('${user}',t,c,100,'week',null,'${source}',req,'fp_'||req);
   perform public.complete_scan_credit_reservation('${user}',r.event_id,jsonb_build_object('user_id','${user}','scan_type',t,
    'job_fingerprint',md5(req),'job_description_hash',repeat(md5('desc_'||req),2),'cv_fingerprint','none','description_state','manual_paste','scan_quality','manual_paste',
    'result_json',jsonb_build_object('summary','local fixture'),'credits_charged',c,'expires_at',now()+interval '1 day'),
    'test-monthly',req,'fp_'||req);
  end loop; end $$;`);
  assert.equal(quota().scans_used,199);assert.equal(quota().scans_remaining,1);
  assert.equal(Number(sql(`select -sum(credits_delta) from public.scan_credit_events where user_id='${user}' and event_type='scan_credit_debit' and request_id like 'bulk_%';`)),1124);
  console.log('PASS 199 mixed-depth completions count once each; 2/5/10 cost ledger retained');
  const contenders=await Promise.all(['race_a','race_b','race_c'].map(r=>parallelSql(reserve(r,'deep',10))));
  assert.equal(contenders.filter(x=>x.status===0).length,1);
  assert.ok(contenders.filter(x=>x.status!==0).every(x=>x.stderr.includes('MONTHLY_SCAN_LIMIT_REACHED')));
  assert.equal(quota().scans_reserved,1);assert.equal(quota().scans_used,199);assert.equal(quota().scans_remaining,0);
  const winner=contenders.findIndex(x=>x.status===0), request=['race_a','race_b','race_c'][winner], id=contenders[winner].stdout;
  assert.equal(sql(reserve(request,'deep',10)),id);
  sql(`select * from public.refund_scan_credit_reservation('${user}','${id}','fixture failure',null);`);
  assert.equal(quota().scans_remaining,1);assert.equal(sql(complete(id,request,'deep',10)),'already_refunded');
  const final=sql(reserve('final','full',5));sql(complete(final,'final','full',5));
  assert.equal(quota().scans_used,200);assert.equal(quota().scans_reserved,0);
  assert.equal(sql(complete(final,'final','full',5)),'already_completed');
  assert.equal(sql(reserve('final','full',5)),final);
  assert.match(sql(reserve('201'),true).stderr,/MONTHLY_SCAN_LIMIT_REACHED/);
  sql(sync(`'${initial.period_start}'`,`'${initial.period_end}'`));assert.equal(quota().scans_used,200);
  console.log('PASS concurrent 200/201 boundary, pending replay, refund, refunded completion, completed retries and webhook replay');
  // Move the fixture clock's old period back; keep its ledger bound to that old period.
  sql(`update public.subscriptions set current_period_start=current_period_start-interval '31 days',current_period_end=current_period_end-interval '31 days' where user_id='${user}';
   update public.scan_credit_events set quota_period_start=quota_period_start-interval '31 days',quota_period_end=quota_period_end-interval '31 days' where user_id='${user}' and quota_subscription_id is not null;`);
  const previous=quota();const nextStart=previous.period_end;
  sql(sync(`'${nextStart}'`,`'${nextStart}'::timestamptz+interval '1 month'`));
  assert.equal(quota().scans_used,0);assert.equal(quota().scans_remaining,200);
  const renewed=quota();const next=sql(reserve('renewed'));sql(complete(next,'renewed'));
  sql(sync(`'${renewed.period_start}'`,`'${renewed.period_end}'`));assert.equal(quota().scans_used,1);
  assert.match(sql(sync(`'${previous.period_start}'`,`'${previous.period_end}'`),true).stderr,/SCAN_QUOTA_PERIOD_STALE/);
  sql(sync(`'${renewed.period_start}'`,`'${renewed.period_end}'`,'canceled'));
  assert.match(sql(reserve('after_cancel','quick',2,user,null),true).stderr,/SCAN_QUOTA_PERIOD_INVALID/);
  assert.equal(quota().scans_used,1);
  sql(sync(`'${renewed.period_start}'`,`'${renewed.period_end}'`,'active','true'));
  assert.match(sql(reserve('on_hold','quick',2,user,null),true).stderr,/SCAN_QUOTA_PERIOD_INVALID/);
  console.log('PASS renewal creates a fresh period, replay never resets, stale period rejected, cancellation and review hold block new quota work');
  sql(sync(`'${renewed.period_start}'`,`'${renewed.period_end}'`,'active','false'));
  const inFlight = sql(reserve('cross_period','deep',10));
  sql(`update public.subscriptions set current_period_start=current_period_start-interval '31 days',current_period_end=current_period_end-interval '31 days' where user_id='${user}';
    update public.scan_credit_events set quota_period_start=quota_period_start-interval '31 days',quota_period_end=quota_period_end-interval '31 days' where user_id='${user}' and quota_subscription_id is not null;`);
  const oldPeriod = quota();
  sql(sync(`'${oldPeriod.period_end}'`, `'${oldPeriod.period_end}'::timestamptz+interval '1 month'`));
  sql(complete(inFlight,'cross_period','deep',10));
  assert.equal(quota().scans_used,0);
  assert.equal(quota().scans_remaining,200);
  assert.equal(sql(`select count(*) from public.scan_credit_events where related_event_id='${inFlight}' and event_type='scan_completed';`),'1');
  assert.equal(sql(`select quota_period_end < now() from public.scan_credit_events where id='${inFlight}';`),'t');
  console.log('PASS completion across renewal remains charged to its reserved period');
  sql(`select public.sync_stripe_subscription_entitlement_v2('${legacy}','cus_legacy','sub_legacy','active','pro','pro',now()+interval '1 month',false);`);
  for(let i=0;i<10;i++) sql(reserve(`legacy_${i}`,'deep',10,legacy,100,'analyze-job'));
  assert.match(sql(reserve('legacy_11','quick',2,legacy,100,'analyze-job'),true).stderr,/SCAN_LIMIT_REACHED/);
  assert.equal(sql(`select count(*) from public.scan_credit_events where user_id='${legacy}' and quota_subscription_id is not null;`),'0');
  for(let i=0;i<4;i++) sql(reserve(`free_${i}`,'quick',2,free,8,'analyze-job').replace("8,'week'","8,'lifetime'"));
  assert.match(sql(reserve('free_5','quick',2,free,8,'analyze-job').replace("8,'week'","8,'lifetime'"),true).stderr,/SCAN_LIMIT_REACHED/);
  console.log('PASS legacy Pro credits and Free lifetime credits remain unchanged');
  for (const signature of ['get_monthly_scan_quota(uuid)', 'sync_stripe_subscription_entitlement_v3(uuid,text,text,text,text,text,timestamptz,boolean,timestamptz,text)']) {
    assert.equal(sql(`select has_function_privilege('service_role','public.${signature}','execute');`), 't');
    for (const role of ['anon','authenticated']) assert.equal(sql(`select has_function_privilege('${role}','public.${signature}','execute');`), 'f');
  }
  // Separate users prove each depth may consume the entire shared allowance.
  for (const [type,cost] of [['quick',2],['full',5],['deep',10]]) {
    const depthUser = randomUUID();
    try {
      sql(`insert into auth.users(id) values('${depthUser}');`);
      sql(sync().replaceAll(user, depthUser).replaceAll('sub_monthly', `sub_${type}`).replaceAll('cus_monthly', `cus_${type}`));
      for (let i=0; i<200; i++) {
        const request=`${type}_${i}`;
        const id=sql(reserve(request,type,cost,depthUser));
        sql(complete(id,request,type,cost).replaceAll(user,depthUser));
      }
      assert.equal(sql(`select scans_used from public.get_monthly_scan_quota('${depthUser}');`), '200');
      assert.match(sql(reserve('201',type,cost,depthUser),true).stderr,/MONTHLY_SCAN_LIMIT_REACHED/);
      assert.equal(Number(sql(`select -sum(credits_delta) from public.scan_credit_events where user_id='${depthUser}' and event_type='scan_credit_debit';`)), 200*cost);
    } finally { sql(`delete from auth.users where id='${depthUser}';`); }
    console.log(`PASS all 200 ${type} scans, exact cost accounting, and 201st refusal`);
  }
 } finally { sql(`delete from auth.users where id in ('${user}','${legacy}','${free}');`); }
}
main().catch(e=>{console.error(e);process.exitCode=1});
