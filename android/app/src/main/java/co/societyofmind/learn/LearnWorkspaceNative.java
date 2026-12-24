package co.societyofmind.learn;

import android.net.Uri;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import java.util.*;

/** Unlock/shortcut replies only to the exact canonical main frame. */
@CapacitorPlugin(name="LearnWorkspaceNative")
public class LearnWorkspaceNative extends Plugin {
    private static final String ORIGIN="https://learn.societyofmind.co";
    private WorkspaceDeviceTools tools;
    private boolean trusted(){
        try{Uri u=Uri.parse(bridge.getWebView().getUrl());return "https".equals(u.getScheme())&&"learn.societyofmind.co".equals(u.getHost())&&(u.getPort()==-1||u.getPort()==443);}
        catch(Exception e){return false;}
    }
    @Override public void load(){
        if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))return;
        MainActivity activity=(MainActivity)getActivity();
        tools=new WorkspaceDeviceTools(activity);
        activity.listenQuickNote(()->{if(trusted())bridge.getWebView().evaluateJavascript("window.dispatchEvent(new Event('som-quick-note-requested'))",null);});
        try{
            WebViewCompat.addWebMessageListener(bridge.getWebView(),"learnWorkspaceBridge",Collections.singleton(ORIGIN),(view,message,origin,main,reply)->{
                if(!main||!"https".equals(origin.getScheme())||!"learn.societyofmind.co".equals(origin.getHost())||(origin.getPort()!=-1&&origin.getPort()!=443)||!trusted()||message.getType()!=WebMessageCompat.TYPE_STRING||message.getData()==null||message.getData().length()>4096)return;
                try{
                    JSONObject request=new JSONObject(message.getData());String id=request.optString("id","");
                    if(!id.matches("[A-Za-z0-9_-]{1,64}"))return;
                    java.util.function.Consumer<JSONObject> respond=value->send(reply,id,value);
                    switch(request.optString("method")){
                        case "probe":respond.accept(WorkspaceDeviceTools.result("ready",true));break;
                        case "quickNote":{
                            String note=activity.takeQuickNoteRequest();
                            respond.accept(note==null?new JSONObject():WorkspaceDeviceTools.result("requestId",note));break;
                        }
                        case "authenticate":tools.authenticate(request.optString("challenge",null),request.optString("docId",null),request.optString("owner",null),respond);break;
                    }
                }catch(Exception ignored){}
            });
        }catch(Exception ignored){/* fail closed; never expose a legacy JavascriptInterface */}
    }
    private void send(JavaScriptReplyProxy reply,String id,JSONObject value){
        getActivity().runOnUiThread(()->{if(!trusted())return;try{reply.postMessage(new JSONObject().put("id",id).put("result",value).toString());}catch(Exception ignored){}});
    }
    @Override protected void handleOnDestroy(){
        if(tools!=null)tools.destroy();
    }
}
