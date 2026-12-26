// The one Sign in step: every link to Learn's sign-in first says, in a small
// dialog, what the Google page will ask for and why. Continue then follows the
// same link, so web navigation and the Android sign-in both work unchanged.
const LOGIN="https://api.societyofmind.co/login?";
let approved=false,dialog=null;
function explain(href){
  if(dialog?.open)return;
  dialog=document.createElement("dialog");dialog.className="learn-dialog sign-in-dialog";dialog.setAttribute("aria-labelledby","sign-in-title");
  const icon=d=>`<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  dialog.innerHTML=`<h2 id="sign-in-title">Sign in</h2><div class="learn-dialog-body">
    <ul><li>${icon("M20 11a8 8 0 0 0-14-4L4 9m0-5v5h5M4 13a8 8 0 0 0 14 4l2-2m0 5v-5h-5")}<span>Syncs your progress and notes</span></li>
    <li>${icon("M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z")}<span>Keeps notebooks in your Google Drive</span></li>
    <li>${icon("M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z")}<span>Sees only files it creates or you pick</span></li></ul>
    <button type="button" class="btn primary" value="go">Continue with Google</button>
    <p><button type="button" value="cancel">Cancel</button> <a href="https://learn.societyofmind.co/privacy/" target="_blank" rel="noopener">Privacy</a></p></div>`;
  const box=dialog,from=document.activeElement;
  box.addEventListener("close",()=>{box.remove();if(from?.isConnected)from.focus?.();});
  box.querySelector("[value=cancel]").onclick=()=>box.close();
  box.querySelector("[value=go]").onclick=()=>{
    box.close();
    const a=document.createElement("a");a.hidden=true;a.href=href;document.body.append(a);
    approved=true;try{a.click();}finally{approved=false;a.remove();}
  };
  document.body.append(box);box.showModal();box.querySelector("[value=go]").focus();
}
// On window, so it comes before the Android shell's own link handler.
window.addEventListener("click",event=>{
  const link=event.target.closest?.("a[href]");
  if(approved||!link?.href.startsWith(LOGIN)||(window.learnAuthProvider||document.body.dataset.authProvider)!=="google"||window.__somIOSNative===true)return;
  if(window.tabletOffline&&typeof window.learnNativeSession?.consumeGoogle!=="function")return;
  event.preventDefault();event.stopImmediatePropagation();explain(link.href);
},true);
