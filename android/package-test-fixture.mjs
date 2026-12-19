// Production plan in test fixtures only, for compatibility tests against the current website.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {buildHostedCourseCatalog} from '../course-catalog-build.mjs';
const dir='app/build/catalog-test/';
mkdirSync(dir,{recursive:true});
const snapshot=await buildHostedCourseCatalog(name=>readFileSync('../'+name,'utf8'));
writeFileSync(dir+'course-catalog-fixture.json',JSON.stringify(snapshot));
