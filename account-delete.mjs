const API="https://api.societyofmind.co", $=id=>document.getElementById(id);
let user=null;
async function request(path,body,account=null){
 const response=await fetch(API+path,{method:"POST",credentials:"include",cache:"no-store",headers:{"Content-Type":"application/json",...(account?{"X-Learn-Account":String(account.id)}:{})},body:JSON.stringify(body)});
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(result.error||"Request unavailable. Please try again.");
 return result;
}
async function start(){
 if(document.body.dataset.deletionEnabled!=="1"){$("delete-status").textContent="The account deletion service is not enabled in this environment.";return;}
 const h=location.hash,m=/^#login=([A-Za-z0-9_-]{32})$/.exec(h),apple=/^#apple-login=([A-Za-z0-9_-]{32})$/.exec(h);
 if(m||apple||h.startsWith("#login-error=")||h.startsWith("#apple-error="))history.replaceState(null,"",location.pathname);
 try{
  const result=m?await window.learnWebSession.signIn(m[1]):apple?await request("/apple-web-session",{code:apple[1]}):await window.learnWebSession.probe();
  user=result.user||null;
  if(user){$("delete-status").textContent="Signed in as "+String(user.login||"Account")+". This request applies to this verified account.";$("delete-form").hidden=false;}
  else{$("delete-status").textContent="Sign in to verify the account you want deleted.";$("delete-signin").hidden=false;}
  const config=await fetch(API+"/auth-config",{cache:"no-store"}).then(r=>r.json()).catch(()=>({}));
  $("apple-delete-signin").hidden=!config.appleWebEnabled;
 }catch(error){$("delete-status").textContent=error.message;$("delete-signin").hidden=false;}
}
$("delete-form").addEventListener("submit",async e=>{
 e.preventDefault();if(!user)return;
 const btn=e.currentTarget.querySelector("button");btn.disabled=true;
 try{
  const result=await request("/account/delete",{confirm:$("delete-confirm").value},user);
  $("delete-form").hidden=true;$("delete-status").textContent="Deletion requested. Your account's sessions have been revoked. This is not yet a confirmation of completed deletion.";
  const receipt=$("delete-receipt");receipt.hidden=false;receipt.textContent="Keep this private receipt: "+result.ticket;$("receipt").value=result.ticket;user=null;
  // Clear only persisted login metadata, not unrelated guest or provider data.
  try{localStorage.removeItem("cpp-refresh-account-v1");}catch{}
 }catch(error){$("delete-status").textContent=error.message;btn.disabled=false;}
});
$("receipt-form").addEventListener("submit",async e=>{
 e.preventDefault();const btn=e.currentTarget.querySelector("button");btn.disabled=true;
 try{const result=await request("/account/deletion/status",{ticket:$("receipt").value.trim()});$("receipt-status").textContent=result.status==="completed"?"Account deletion completed.":"Deletion is queued or still processing.";}
 catch(error){$("receipt-status").textContent=error.message;}finally{btn.disabled=false;}
});
start();
