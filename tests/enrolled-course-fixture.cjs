const assert=require('node:assert/strict');
const accountKey='cpp-refresh-account-v1';
// Public cards come first, in published order; enrolled courses follow.
const publicTitles=require('../worker/published/course-catalog-v1.json').courses.map(c=>c.title);
function fixtures(seed){
 const make=(id,title,eyebrow)=>{
  const course=structuredClone(seed),path='/'+id+'/';
  for(const day of course.plan.days) for(const concept of day.concepts)
   if(concept.slug) concept.read=concept.read.replace(course.path,path);
  return Object.assign(course,{id,title,eyebrow,path,progressKey:'som-'+id+'-progress-v1'});
 };
 return [
  make('private-berkeley-fixture','Berkeley fixture','UC Berkeley · Spring 2026'),
  make('private-cs330-fixture','CS330 fixture','Stanford · Fall 2022')
 ];
}
async function assertGrid(page,courses,android=false){
 const expected=[...publicTitles,...courses.map(c=>c.title)];
 assert.deepEqual(await page.locator('.courses > .course h2').allTextContents(),expected);
 assert.equal(await page.locator('main .course').count(),expected.length);
 assert.equal(await page.locator('.private-courses,[aria-label="Your private courses"]').count(),0);
 assert.doesNotMatch(await page.locator('main').innerText(),/your private courses|private course/i);
 for(const c of courses){
  const link=page.locator('.courses > a.course[data-key="'+c.progressKey+'"]');
  assert.equal(await link.getAttribute('href'),(android?'/c++/index.html':'/c++/')+'?course='+c.id);
  assert.equal(await link.locator('.eyebrow').textContent(),c.eyebrow);
  assert.equal(await link.locator('.stats > div').count(),c.stats.length);
  assert.equal(await link.locator('.cta .go').innerText(),'Start the course');
 }
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
}
module.exports={fixtures,assertGrid,accountKey,publicTitles};
