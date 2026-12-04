/* Uses unchanged product rendering functions and unchanged recorded result objects. */
window.addEventListener('load',()=>{
  const host=document.getElementById('recorded-host'), panel=document.getElementById('manualResultPanel');
  if(!panel||typeof renderManualScanResult!=='function')throw Error('Current popup renderer is incompatible with recorded replay');
  host.replaceChildren(panel);
  function replay(tier){
    if(!['quick','full','deep'].includes(tier))throw Error('Unknown recorded tier');
    const result=structuredClone(globalThis.__recordedData.results[tier]);
    manualResultState={result,response:{},scanType:tier,job:structuredClone(globalThis.__recordedData.job),mode:'manual_paste'};
    manualResultActiveTab='decision';
    renderManualScanResult(result,{}, {preserveFocus:true});
    for(const button of document.querySelectorAll('[data-replay-tier]'))button.setAttribute('aria-pressed',String(button.dataset.replayTier===tier));
    document.body.dataset.recordedTier=tier;
    globalThis.__recordedRendered={tier,result};
    window.scrollTo(0,0);
  }
  for(const button of document.querySelectorAll('[data-replay-tier]'))button.addEventListener('click',()=>replay(button.dataset.replayTier));
  replay('quick');
});
