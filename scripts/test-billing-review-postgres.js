#!/usr/bin/env node
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { spawn, spawnSync } = require("node:child_process");

const dbUrl = process.env.SUPABASE_DB_URL || "";
const psql = process.env.PSQL_BIN || "psql";
const userId = randomUUID();
const signature = "public.sync_stripe_subscription_entitlement_v2(uuid,text,text,text,text,text,timestamptz,boolean)";
const sync = (hold) => `select public.sync_stripe_subscription_entitlement_v2('${userId}', 'cus_hold', 'sub_hold', 'active', 'plus', 'plus', null, ${hold});`;
const args = ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", `--dbname=${dbUrl}`];

main().catch((error) => { console.error(error); process.exitCode = 1; });

async function main() {
  assert.equal(process.env.ROLESIFT_DISPOSABLE_DB, "1");
  assert.ok(["localhost", "127.0.0.1", "::1", "[::1]"].includes(new URL(dbUrl).hostname), "Local disposable database only");
  try {
    sql(`insert into auth.users (id, email) values ('${userId}', 'hold-${userId}@example.invalid');`);
    assert.equal(sql(sync("false")), "plus");
    assert.equal(sql(sync("true")), "free");
    assertState(true, "free");
    assert.equal(sql(sync("null")), "free");
    sql(`select public.sync_stripe_subscription_entitlement('${userId}', 'cus_hold', 'sub_hold', 'active', 'plus', 'plus', null);`);
    assertState(true, "free");
    assert.equal(sql(sync("false")), "plus");
    assertState(false, "plus");

    for (const role of ["anon", "authenticated"]) {
      assert.equal(sql(`select has_function_privilege('${role}', '${signature}', 'EXECUTE');`), "f");
      const denied = spawnSync(psql, [...args, "-c", `set role ${role}; ${sync("false")}`], { encoding: "utf8" });
      assert.notEqual(denied.status, 0);
      assert.match(denied.stderr, /permission denied/);
    }
    assert.equal(sql(`select has_function_privilege('service_role', '${signature}', 'EXECUTE');`), "t");

    // Both orders contend on the same subscription row. A webhook cannot drop
    // a review hold, even if it began before reconciliation committed.
    for (const first of ["true", "null"]) {
      sql(sync("false"));
      await Promise.all([
        asyncSql(`begin; ${sync(first)} select pg_sleep(0.15); commit;`),
        asyncSql(sync(first === "true" ? "null" : "true"))
      ]);
      assertState(true, "free");
    }

    // A failure writing the profile must roll back the subscription update too.
    sql(`create function pg_temp.reject_test_profile() returns trigger language plpgsql as $$ begin raise exception 'injected profile failure'; end; $$;
      begin;
      create trigger billing_hold_test_failure before update on public.profiles for each row when (new.user_id = '${userId}') execute function pg_temp.reject_test_profile();
      do $$ begin
        begin perform public.sync_stripe_subscription_entitlement_v2('${userId}', 'cus_hold', 'sub_hold', 'active', 'plus', 'plus', null, false);
          raise exception 'expected failure';
        exception when others then
          if sqlerrm <> 'injected profile failure' then raise; end if;
        end;
      end; $$;
      drop trigger billing_hold_test_failure on public.profiles;
      commit;`);
    assertState(true, "free");
    console.log("Billing review Postgres checks passed: hold, preserve, clear, legacy caller, role denial, concurrent writes, atomic rollback.");
  } finally {
    sql(`delete from auth.users where id = '${userId}';`);
  }
}

function assertState(held, plan) {
  const row = JSON.parse(sql(`select json_build_object('hold', s.billing_review_required, 'plan', p.plan, 'status', s.status) from public.subscriptions s join public.profiles p using (user_id) where s.user_id = '${userId}';`));
  assert.deepEqual(row, { hold: held, plan, status: "active" });
}
function sql(text) {
  const result = spawnSync(psql, [...args, "-c", text], { encoding: "utf8", timeout: 15000 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stdout.trim();
}
function asyncSql(text) {
  return new Promise((resolve, reject) => {
    const child = spawn(psql, [...args, "-c", text], { timeout: 15000 });
    let error = "";
    child.stdout.resume();
    child.stderr.on("data", (chunk) => { error += chunk; });
    child.on("error", reject);
    child.on("close", (code) => code === 0 ? resolve() : reject(new Error(error)));
  });
}
