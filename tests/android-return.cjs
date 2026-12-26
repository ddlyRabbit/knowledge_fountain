// The sign-in return page opens the app that asked: Google Play or direct APK.
const assert=require('assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'../android-return.html'),'utf8'),code=/<script>([\s\S]*?)<\/script>/.exec(html)[1];
const nonce='N'.repeat(43),login='L'.repeat(32);
function open(search,hash='#login='+login){
  const link={hidden:true},text={},window={};window.top=window;
  vm.runInNewContext(code,{window,top:window,URLSearchParams,location:{search,hash,pathname:'/c++/android-return.html'},history:{replaceState(){}},document:{querySelector:s=>s==='a'?link:text}});
  return link;
}
const target=app=>'intent://signin/'+nonce+'/'+login+'#Intent;scheme='+app+';package='+app+';end';
assert.equal(open('?state='+nonce).href,target('co.societyofmind.learn.preview'));
assert.equal(open('?state='+nonce+'&app=play').href,target('co.societyofmind.learn'));
assert.equal(open('?state='+nonce+'&app=evil').href,target('co.societyofmind.learn.preview'));
assert.equal(open('?state=bad&app=play').hidden,true);assert.equal(open('?state='+nonce,'').hidden,true);
console.log('Sign-in returns to the app that started it');
