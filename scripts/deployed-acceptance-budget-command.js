'use strict';
// JSON stdin keeps observations and control state out of shell interpolation.
const fs=require('node:fs'),path=require('node:path'),budget=require('./lib/deployed-acceptance-budget');
const root=path.resolve(__dirname,'..'),ledger=path.join(root,'artifacts/launch-2026-12-01/ai-acceptance/budget-ledger.json');
const run=process.argv[2]||'hosted-success-v19';
if(!/^[a-z0-9-]{1,60}$/.test(run))throw Error('Invalid run name');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'artifacts/launch-2026-12-02',run,'manifest.json')));
const args=JSON.parse(fs.readFileSync(0,'utf8'));
const actions={reserve:()=>budget.reservePhase(ledger,manifest),send:()=>budget.recordSendIntent(ledger,manifest.phase,args.id),settle:()=>budget.settleInvocation(ledger,manifest,args.attestation),unknown:()=>budget.markUnknown(ledger,manifest.phase,args.id,args.reason),cancel:()=>budget.cancelUnsent(ledger,manifest,args.evidence),close:()=>budget.reconcileClose(ledger,manifest.phase)};
if(!Object.hasOwn(actions,args.action))throw Error('Unsupported action');
console.log(JSON.stringify(actions[args.action]()));
