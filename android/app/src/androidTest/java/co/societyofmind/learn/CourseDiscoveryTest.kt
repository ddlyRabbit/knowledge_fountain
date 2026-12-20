package co.societyofmind.learn

import android.os.SystemClock
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class CourseDiscoveryTest {
    @Test fun installedAppRefreshesAuthorizedCardsOnResume() {
        CatalogTestData.install()
        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                fun js(script:String):String {
                    val result=ArrayBlockingQueue<String>(1)
                    scenario.onActivity { it.bridge.webView.evaluateJavascript(script) { value -> result.offer(value) } }
                    return result.poll(4,TimeUnit.SECONDS) ?: "timeout"
                }
                fun waitFor(expression:String) {
                    repeat(100) {
                        if(js("Boolean($expression)")=="true")return
                        SystemClock.sleep(150)
                    }
                    fail("Missing $expression, fixture error="+js("window.fixtureError"))
                }
                val key="cpp-refresh-account-v1"
                val grid=".courses > a.course"
                val shared="$grid[href*=private-berkeley-fixture]"
                val restricted="$grid[href*=private-owner-fixture]"
                waitFor("document.querySelector('$grid[href*=python-robotics]') && document.querySelector('.catalog-update-status')?.dataset.refreshing==='false'")
                val previous=js("localStorage.getItem('$key')")
                val script="""
                    (async()=>{
                        const cache=await import(new URL('/course-cache.mjs',location.href).href);
                        const base=(await cache.cachedCatalog()).courses.find(c=>c.id==='python-robotics');
                        function make(id,title){
                            const course=JSON.parse(JSON.stringify(base)),path='/'+id+'/';
                            for(const day of course.plan.days)for(const concept of day.concepts)
                                if(concept.slug)concept.read=concept.read.replace(course.path,path);
                            return Object.assign(course,{id,path,title,progressKey:'som-'+id+'-progress-v1'});
                        }
                        const shared=make('private-berkeley-fixture','Berkeley fixture');
                        const owner=make('private-owner-fixture','Owner only fixture');
                        // Simulate a WebView without AbortSignal.any and a server-side publication
                        // after the existing account has already opened the Courses grid.
                        Object.defineProperty(AbortSignal,'any',{value:undefined,configurable:true});
                        window.fetch=async(input,options={})=>{
                            if(String(input)!=='https://api.societyofmind.co/private-course-catalog/v1.json')
                                return new Response(null,{status:404});
                            const auth=new Headers(options.headers).get('Authorization');
                            const a=auth==='Bearer '+'A'.repeat(43),b=auth==='Bearer '+'B'.repeat(43);
                            if(options.credentials!=='omit'||(!a&&!b))return new Response(null,{status:401});
                            const courses=window.live?(a?[shared,owner]:[shared]):[];
                            window.fetched=true;
                            return new Response(JSON.stringify({schemaVersion:1,courses}),
                                {headers:{'Content-Type':'application/json'}});
                        };
                        window.switchAccount=(id,letter)=>{
                            if(!id)localStorage.removeItem('$key');
                            else localStorage.setItem('$key',JSON.stringify({user:{id},token:letter.repeat(43)}));
                            window.dispatchEvent(new StorageEvent('storage',{key:'$key'}));
                        };
                        window.switchAccount(7,'B');
                    })().catch(e=>window.fixtureError=String(e));true
                """
                try {
                    js(script)
                    waitFor("window.fetched")
                    assertEquals("null",js("document.querySelector('$shared')"))
                    js("window.live=true")
                    scenario.moveToState(Lifecycle.State.CREATED)
                    scenario.moveToState(Lifecycle.State.RESUMED)
                    waitFor("document.querySelector('$shared h2')?.textContent==='Berkeley fixture'")
                    assertEquals("true",js("!!document.querySelector('$grid[data-key=\"cpp-refresh-progress-v1\"]') && !!document.querySelector('$grid[href*=python-robotics]')"))
                    assertEquals("false",js("document.body.innerText.includes('Owner only fixture')"))
                    js("switchAccount(42,'A')")
                    waitFor("document.querySelector('$restricted')")
                    js("switchAccount(7,'B')")
                    waitFor("document.querySelector('$shared') && !document.querySelector('$restricted')")
                    js("switchAccount(7,'X')")
                    waitFor("document.querySelector('#acct').textContent==='Sign in again' && !document.querySelector('$shared')")
                    js("switchAccount(0)")
                    waitFor("document.querySelector('#acct').textContent==='Sign in'")
                    assertEquals("false",js("document.body.innerText.includes('Berkeley fixture') || document.body.innerText.includes('Owner only fixture')"))
                } finally {
                    js("if($previous===null)localStorage.removeItem('$key');else localStorage.setItem('$key',$previous)")
                }
            }
        } finally { CatalogTestData.install(null) }
    }
}
