package co.societyofmind.learn;

import android.app.Activity;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;
import java.util.Collections;
import org.json.JSONObject;

/** Drive authorization is intentionally NOT a callable Capacitor plugin method.
 * A legacy JavascriptInterface could be invoked from untrusted content frames.
 * Only the trusted course main frame receives this dedicated reply channel. */
@CapacitorPlugin(name="StudyDriveNative")
public class StudyDriveNative extends Plugin {
    private static final String ORIGIN="https://learn.societyofmind.co";
    private static final String SCOPE="https://www.googleapis.com/auth/drive.file";
    private ActivityResultLauncher<IntentSenderRequest> launcher;
    private Request pending;
    private String lastAccessToken;
    private static final class Request {
        final String id;
        final boolean interactive,force,selectAccount;
        final JavaScriptReplyProxy reply;
        Request(String id,boolean interactive,boolean force,boolean selectAccount,JavaScriptReplyProxy reply){
            this.id=id;this.interactive=interactive;this.force=force;this.selectAccount=selectAccount;this.reply=reply;
        }
    }

    @Override public void load() {
        if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))return;
        launcher=getActivity().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(),result->{
            Request request=pending;pending=null;if(request==null)return;
            if(result.getResultCode()!=Activity.RESULT_OK||result.getData()==null){fail(request,"Google authorization canceled");return;}
            try{resolve(request,Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(result.getData()));}
            catch(Exception e){fail(request,"Google authorization failed");}
        });
        try{
            WebViewCompat.addWebMessageListener(bridge.getWebView(),"studyDriveAuthBridge",Collections.singleton(ORIGIN),
              (view,message,origin,mainFrame,reply)->{
                if(!mainFrame||!"https".equals(origin.getScheme())||!"learn.societyofmind.co".equals(origin.getHost())||(origin.getPort()!=-1&&origin.getPort()!=443)||message.getType()!=WebMessageCompat.TYPE_STRING||message.getData()==null)return;
                try {
                    JSONObject json=new JSONObject(message.getData());String id=json.optString("id","");
                    if(!id.matches("[A-Za-z0-9_-]{1,64}"))return;
                    Request req=new Request(id,json.optBoolean("interactive",false),json.optBoolean("force",false),json.optBoolean("selectAccount",false),reply);
                    // Non-secret readiness probe for installed-device tests.
                    if("probe".equals(json.optString("method"))) {
                        JSObject ready=new JSObject();ready.put("id",id);ready.put("ready",true);send(req,ready);
                    }else if("consumeGoogle".equals(json.optString("method"))) {
                        JSONObject grant=((MainActivity)getActivity()).takeGoogleSignIn();
                        JSObject replyData=new JSObject();replyData.put("id",id);
                        if(grant!=null)replyData.put("result",grant);else replyData.put("error","Sign-in expired. Please sign in again.");
                        send(req,replyData);
                    }else if("authorize".equals(json.optString("method")))authorize(req);
                }catch(Exception ignored){/* no tokens or request data written to logs */}
              });
        }catch(Exception ignored){/* no legacy fallback; Drive auth unavailable */}
    }
    private void authorize(Request req){
        if(pending!=null){fail(req,"Google authorization already open");return;}
        pending=req;
        try {
            if(req.force&&lastAccessToken!=null) {
                String stale=lastAccessToken;
                Identity.getAuthorizationClient(getActivity()).clearToken(ClearTokenRequest.builder().setToken(stale).build())
                    .addOnSuccessListener(ignored->{if(stale.equals(lastAccessToken))lastAccessToken=null;request(req);})
                    .addOnFailureListener(e->{if(pending==req){pending=null;fail(req,"Could not refresh Google authorization");}});
            }else request(req);
        }catch(Exception e){pending=null;fail(req,"Google authorization unavailable");}
    }
    private void request(Request req){
        if(pending!=req)return;
        try{
            AuthorizationRequest.Builder builder=new AuthorizationRequest.Builder()
                .setRequestedScopes(java.util.Arrays.asList(new Scope(SCOPE),new Scope("openid"),new Scope("https://www.googleapis.com/auth/userinfo.profile"))).setOptOutIncludingGrantedScopes(true);
            if(req.interactive&&req.selectAccount)builder.setPrompt(AuthorizationRequest.Prompt.SELECT_ACCOUNT);
            Identity.getAuthorizationClient(getActivity()).authorize(builder.build())
                .addOnSuccessListener(r->{
                    if(pending!=req)return;
                    if(r.hasResolution()){
                        if(!req.interactive){pending=null;fail(req,"Google authorization needed");return;}
                        try{launcher.launch(new IntentSenderRequest.Builder(r.getPendingIntent()).build());}
                        catch(Exception e){pending=null;fail(req,"Unable to open Google authorization");}
                    }else{pending=null;resolve(req,r);}
                }).addOnFailureListener(e->{if(pending==req){pending=null;fail(req,"Google authorization unavailable");}});
        }catch(Exception e){pending=null;fail(req,"Google authorization unavailable");}
    }
    private void fail(Request req,String message){JSObject data=new JSObject();data.put("id",req.id);data.put("error",message);send(req,data);}
    private void send(Request req,JSObject data){try{req.reply.postMessage(data.toString());}catch(Exception ignored){/* frame may have navigated */}}
    private void resolve(Request req,AuthorizationResult result){
        if(result.getAccessToken()==null||!result.getGrantedScopes().contains(SCOPE)){fail(req,"Google did not grant limited Drive access");return;}
        java.util.Set<String> allowed=new java.util.HashSet<>(java.util.Arrays.asList(SCOPE,"openid","profile","email","https://www.googleapis.com/auth/userinfo.profile","https://www.googleapis.com/auth/userinfo.email"));
        if(!allowed.containsAll(result.getGrantedScopes())){fail(req,"Google returned broader permissions than requested");return;}
        lastAccessToken=result.getAccessToken();JSObject data=new JSObject();data.put("id",req.id);
        data.put("accessToken",lastAccessToken);data.put("grantedScopes",new JSArray(result.getGrantedScopes()));
        send(req,data);
    }
}
