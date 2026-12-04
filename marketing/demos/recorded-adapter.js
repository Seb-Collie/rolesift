/* Isolated renderer adapter: deliberately no authenticated account or scan implementation. */
(() => {
  globalThis.__recordedSafety={blockedNetwork:0,blockedScan:0,messages:[]};
  const block=()=>{globalThis.__recordedSafety.blockedNetwork++;throw Error('Network disabled in recorded offline replay');};
  window.fetch=async()=>block();window.XMLHttpRequest=class{constructor(){block();}};
  window.WebSocket=class{constructor(){block();}};window.EventSource=class{constructor(){block();}};
  navigator.sendBeacon=()=>block();window.open=()=>null;
  const noEvent={addListener(){},removeListener(){}};
  const store={async get(){return{};},async set(){},async remove(){}};
  globalThis.chrome={
    runtime:{id:'recordedofflineexample',lastError:null,onMessage:noEvent,getManifest:()=>({version:'0.0.0',permissions:[]}),getURL:p=>new URL(p,location.href).href,
      openOptionsPage:async()=>{},sendMessage:async(message={})=>{
        globalThis.__recordedSafety.messages.push(message.type);
        if(message.type==='SCAN_JOB'){globalThis.__recordedSafety.blockedScan++;throw Error('Scan disabled: recorded offline replay only');}
        if(['GET_BOOTSTRAP','REFRESH_ACCOUNT_STATUS'].includes(message.type))return{ok:true,profile:{backendUrl:''},auth:{authenticated:false},backendAvailable:false,backendError:'OFFLINE_REPLAY',accountStatus:null,savedScanHandoffs:[]};
        if(message.type==='GET_ACTIVE_TAB_CONTEXT')return{ok:true,tabId:null,url:''};
        return{ok:true,selection:null};
      }},
    storage:{local:store,session:store},tabs:{onActivated:noEvent,onUpdated:noEvent,query:async()=>[],sendMessage:async()=>({ok:false}),create:async()=>{},update:async()=>{}},
    scripting:{executeScript:async()=>[]},permissions:{contains:async()=>false,request:async()=>false,remove:async()=>true},sidePanel:{open:async()=>{},setOptions:async()=>{}}
  };
  document.addEventListener('click',event=>{if(event.target.closest('a,[data-manual-result-action]')){event.preventDefault();event.stopImmediatePropagation();}},true);
})();
