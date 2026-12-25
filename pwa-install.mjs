// An explicit, user-initiated PWA install. Browsers are free to withhold
// installability or their prompt; manual instructions never pretend to install.
export function isNativeOrEmbedded() {
  return window.top !== window.self || window.tabletOffline || window.__somIOSNative === true ||
    ['capacitor:', 'file:'].includes(location.protocol) ||
    (location.protocol==='https:'&&location.hostname==='localhost'&&!location.port) ||
    Boolean(window.Capacitor?.isNativePlatform?.() || window.Capacitor?.Plugins?.WorkspaceNative ||
      window.notebooksDeviceBridge || window.webkit?.messageHandlers?.notebooksDevice);
}
const modes=['standalone','window-controls-overlay','minimal-ui','fullscreen'];
// Steps for browsers that do not offer an install prompt to the page.
export function instructions() {
  const ua=navigator.userAgent||'';
  const ios=/iPad|iPhone|iPod/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1);
  if (ios) return {lead:'Install from Safari:',steps:['Tap the Share button.','Choose Add to Home Screen.','Tap Add.'],note:'Using another browser? Open this page in Safari first.'};
  if (/Android/.test(ua)) return {lead:'Install from your browser menu:',steps:['Open the browser menu (⋮).','Choose Install app or Add to Home screen.'],note:'If neither option appears, open this page in Chrome.'};
  if (/Macintosh/.test(ua)&&/Safari/.test(ua)&&!/(Chrome|Chromium|Edg)/.test(ua))
    return {lead:'Install from Safari (macOS Sonoma or newer):',steps:['Open the File menu.','Choose Add to Dock.'],note:'On older macOS versions, use Chrome or Edge.'};
  if (/Edg\//.test(ua)) return {lead:'Install from Edge:',steps:['Open the Edge menu (⋯).','Choose Apps.','Choose Install this site as an app.'],note:''};
  if (/Chrome|Chromium/.test(ua)) return {lead:'Install from Chrome:',steps:['Open the Chrome menu (⋮).','Choose Cast, save and share.','Choose Install page as app.'],note:'An install icon may also appear at the right of the address bar.'};
  return {lead:'This browser does not support installing Learn as an app.',steps:['Open this page in Chrome or Edge on a computer or Android, or in Safari on iPhone, iPad or Mac.','Choose Install app (or Add to Home Screen / Add to Dock).'],note:'You can keep using Learn in this browser; your progress is saved either way.'};
}
const plain=help=>[help.lead,...help.steps.map((step,i)=>(i+1)+'. '+step),help.note].filter(Boolean).join('\n');
export function mountWebInstall(button, name) {
  if (!button || button.dataset.pwaWired) return;
  button.dataset.pwaWired='1';
  if (isNativeOrEmbedded() || !window.isSecureContext) { button.hidden=true; return; }
  let promptEvent=null,installed=false,pending=false,details;
  const queries=modes.map(mode=>matchMedia('(display-mode: '+mode+')'));
  const standalone=()=>navigator.standalone===true||queries.some(q=>q.matches);
  const paint=()=>{button.hidden=installed||standalone()||isNativeOrEmbedded();button.disabled=pending;};
  const showInstructions=()=>{
    if (!details) {
      details=document.createElement('dialog');
      details.className='pwa-install-help';
      details.setAttribute('aria-label','Install '+name);
      const title=document.createElement('h2');title.textContent='Install '+name;
      const help=instructions(),lead=document.createElement('p'),steps=document.createElement('ol');
      lead.textContent=help.lead;
      for(const step of help.steps){const li=document.createElement('li');li.textContent=step;steps.append(li);}
      const close=document.createElement('button');close.type='button';close.textContent='Done';close.onclick=()=>details.close();
      details.append(title,lead,steps);
      if(help.note){const note=document.createElement('p');note.className='pwa-install-note';note.textContent=help.note;details.append(note);}
      details.append(close);document.body.append(details);
      details.addEventListener('close',()=>{if(!button.hidden)button.focus()});
    }
    if (!details.open) {
      if (typeof details.showModal==='function')details.showModal();
      else window.alert(plain(instructions()));
    }
  };
  const offer=e=>{
    if (button.hidden||installed||standalone()) return;
    if (typeof e.prompt!=='function') return;
    e.preventDefault();promptEvent=e;
  };
  addEventListener('beforeinstallprompt',offer);
  addEventListener('appinstalled',()=>{installed=true;promptEvent=null;if(details?.open)details.close();paint()});
  queries.forEach(q=>q.addEventListener?.('change',paint));
  button.addEventListener('click',async()=>{
    if (installed||standalone()||pending||isNativeOrEmbedded())return;
    const captured=promptEvent;
    if (typeof navigator.install!=='function'&&!captured) {showInstructions();return}
    pending=true;paint();
    try {
      if (typeof navigator.install==='function') {
        // Experimental, feature-detected. The method is invoked synchronously
        // from the click, preserving browser user activation.
        await navigator.install();installed=true;promptEvent=null;
      } else {
        promptEvent=null;const result=await captured.prompt();
        const choice=result?.outcome?result:await captured.userChoice;
        if (choice?.outcome==='accepted')installed=true;
      }
    } catch (error) {
      // Cancellation is not an error or invitation to pester. Another
      // explicit click can open the instructions if the prompt was consumed.
      promptEvent=null;
      if (error?.name!=='AbortError')showInstructions();
    } finally {pending=false;paint()}
  });
  paint();
}
