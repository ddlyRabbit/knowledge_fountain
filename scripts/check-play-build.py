"""Check what a Google Play build of Learn declares and contains: aapt2 path, release APK."""
import re,subprocess,sys,zipfile
tool,apk=sys.argv[1:]
badging=subprocess.run([tool,"dump","badging",apk],check=True,capture_output=True,text=True).stdout
package=re.search(r"package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'",badging)
assert package and package[1]=="co.societyofmind.learn",package
assert re.search(r"targetSdkVersion:'36'",badging)
assert "application-debuggable" not in badging
permissions=set(re.findall(r"uses-permission: name='([^']+)'",badging))
# Anything new here must also be answered in Play Console (App content, Data safety).
allowed={"android.permission.INTERNET","android.permission.ACCESS_NETWORK_STATE","android.permission.WAKE_LOCK",
 "android.permission.RECEIVE_BOOT_COMPLETED","android.permission.FOREGROUND_SERVICE","android.permission.USE_BIOMETRIC",
 "android.permission.USE_FINGERPRINT","com.android.vending.BILLING","co.societyofmind.learn.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"}
assert permissions<=allowed,sorted(permissions-allowed)
manifest=subprocess.run([tool,"dump","xmltree","--file","AndroidManifest.xml",apk],check=True,capture_output=True,text=True).stdout
assert "learn.preview" not in manifest,"direct-APK identity in the Play manifest"
names=zipfile.ZipFile(apk).namelist()
assert not [n for n in names if "digitalink" in n.lower() or "digital_ink" in n.lower()],"handwriting recognizer packaged"
print(f"Play build {package[3]} ({package[2]}): {len(permissions)} permissions, "+", ".join(sorted(p.rsplit('.',1)[1] for p in permissions)))
