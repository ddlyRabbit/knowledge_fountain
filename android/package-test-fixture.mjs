// Production plan in test fixtures only, for compatibility tests against the current website.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {validateHostedCourseCatalog} from '../course-catalog.mjs';
const dir='app/build/catalog-test/';
mkdirSync(dir,{recursive:true});
const snapshot=validateHostedCourseCatalog(JSON.parse(readFileSync('../worker/published/course-catalog-v1.json','utf8')));
writeFileSync(dir+'course-catalog-fixture.json',JSON.stringify(snapshot));
