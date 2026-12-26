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
    <button type="button" class="google-go" value="go"><i><svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.2 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l8 6.21C12.45 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.59 2.96-2.14 5.48-4.68 7.16l7.74 6C44.52 38 46.98 31.89 46.98 24.55z"/><path fill="#FBBC05" d="M10.53 28.57a14.45 14.45 0 0 1 0-9.14l-8-6.21a24 24 0 0 0 0 21.56l8-6.21z"/><path fill="#34A853" d="M24 48c6.47 0 11.91-2.12 15.88-5.77l-7.74-6c-2.15 1.45-4.91 2.31-8.14 2.31-6.26 0-11.55-4.22-13.44-9.94l-8 6.21C6.51 42.62 14.62 48 24 48z"/></svg></i><span>Continue with Google</span></button>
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
