// The one Sign in step: every link to Learn's sign-in first says, in a small
// dialog, what the Google page will ask for and why. Continue then follows the
// same link, so web navigation and the Android sign-in both work unchanged.
const LOGIN="https://api.societyofmind.co/login?";
let approved=false,dialog=null;
function explain(href){
  if(dialog?.open)return;
  dialog=document.createElement("dialog");dialog.className="sign-in-dialog";dialog.setAttribute("aria-labelledby","sign-in-title");
  dialog.innerHTML=`<h2 id="sign-in-title">Sign in to Learn</h2>
    <p>Next you choose your Google account. Google then asks to share two things:</p>
    <dl><dt>Your name and picture</dt><dd>To recognize your account and sync your progress, notes and annotations between devices.</dd>
    <dt>Limited Google Drive access</dt><dd>To save your notebooks and course copies in your own Drive. Learn can open only the files it creates or that you pick, never the rest of your Drive.</dd></dl>
    <p class="muted">Keep the Drive box ticked if Google shows one, so notebooks open without asking again. You can remove access at any time in your Google account. <a href="https://learn.societyofmind.co/privacy/" target="_blank" rel="noopener">Privacy</a></p>
    <div class="row"><button type="button" class="btn" value="cancel">Cancel</button><button type="button" class="btn primary" value="go">Continue to Google</button></div>`;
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
