package co.societyofmind.learn;

import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import org.json.JSONObject;
import java.util.function.Consumer;

/** Native device-only verification: no cloud upload, no raw biometric data. */
final class WorkspaceDeviceTools {
    private final FragmentActivity activity;
    private Consumer<JSONObject> authReply;
    private BiometricPrompt prompt;
    WorkspaceDeviceTools(FragmentActivity activity){this.activity=activity;}
    static JSONObject result(String key,Object value){
        JSONObject r=new JSONObject();try{r.put(key,value);}catch(Exception ignored){}return r;
    }
    static boolean validScope(String challenge,String doc,String owner){
        return challenge!=null&&challenge.matches("[A-Za-z0-9_-]{16,128}")&&doc!=null&&doc.length()>0&&doc.length()<=180&&owner!=null&&owner.length()>0&&owner.length()<=240
            &&doc.chars().noneMatch(Character::isISOControl)&&owner.chars().noneMatch(Character::isISOControl);
    }
    void authenticate(String challenge,String doc,String owner,Consumer<JSONObject> reply){
        if(!validScope(challenge,doc,owner)){reply.accept(result("error","Invalid notebook unlock request"));return;}
        activity.runOnUiThread(()->{
            if(authReply!=null){reply.accept(result("error","Another device prompt is open"));return;}
            int authenticators=BiometricManager.Authenticators.BIOMETRIC_STRONG|BiometricManager.Authenticators.DEVICE_CREDENTIAL;
            if(BiometricManager.from(activity).canAuthenticate(authenticators)!=BiometricManager.BIOMETRIC_SUCCESS){reply.accept(result("unavailable",true));return;}
            authReply=reply;
            try{
                prompt=new BiometricPrompt(activity,ContextCompat.getMainExecutor(activity),new BiometricPrompt.AuthenticationCallback(){
                    @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult success){
                        if(authReply!=reply)return;authReply=null;prompt=null;
                        JSONObject verified=result("verified",true);
                        try{verified.put("challenge",challenge).put("docId",doc).put("owner",owner).put("expiresAt",System.currentTimeMillis()+60_000L);}catch(Exception ignored){}
                        reply.accept(verified);
                    }
                    @Override public void onAuthenticationError(int code,CharSequence message){
                        if(authReply!=reply)return;authReply=null;prompt=null;
                        JSONObject denied=result("verified",false);
                        try{denied.put("cancelled",code==BiometricPrompt.ERROR_CANCELED||code==BiometricPrompt.ERROR_USER_CANCELED||code==BiometricPrompt.ERROR_NEGATIVE_BUTTON);}catch(Exception ignored){}
                        reply.accept(denied);
                    }
                });
                prompt.authenticate(new BiometricPrompt.PromptInfo.Builder().setTitle("Unlock notebook")
                    .setSubtitle("Verify on this device to continue").setAllowedAuthenticators(authenticators).build());
            }catch(Exception e){authReply=null;prompt=null;reply.accept(result("unavailable",true));}
        });
    }
    void destroy(){if(prompt!=null)prompt.cancelAuthentication();prompt=null;authReply=null;}
}
