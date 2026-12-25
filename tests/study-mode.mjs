import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {courseSections,sectionContext,conceptDestinations,sourceReference,parseStudyTime} from "../study-mode.mjs";
const catalog=JSON.parse(readFileSync(new URL("../worker/published/course-catalog-v1.json",import.meta.url)));
test("every public catalogue day and source has stable template IDs",()=>{
  for(const c of catalog.courses.filter(c=>c.plan)){
    const sections=courseSections(c.plan),days=sections.filter(s=>!s.topicId);
    assert.equal(days.length,c.plan.days.length);
    assert.equal(new Set(sections.map(s=>JSON.stringify([s.dayId,s.topicId]))).size,sections.length);
    for(const section of sections){
      assert.match(section.dayId,/^[-\w.:]{1,180}$/);
      if(section.topicId)assert.match(section.topicId,/^[-\w.:]{1,180}$/);
    }
    const day=c.plan.days[0],concept=day.concepts[0];
    const ctx=sectionContext(c,c.plan,day,{id:concept.id,concept});
    assert.equal(ctx.dayId,String(day.n));assert.equal(ctx.topicId,concept.id);
    assert.equal(ctx.sections.length,sections.length);
    const renamed=structuredClone(c);renamed.title="New title";renamed.plan.days[0].theme="Updated title";
    assert.deepEqual(courseSections(renamed.plan).map(s=>[s.dayId,s.topicId]),sections.map(s=>[s.dayId,s.topicId]));
  }
});
test("Concept Mind maps Read & Watch to one section, not duplicate notebooks",()=>{
  const c=catalog.courses.find(c=>c.plan),day=c.plan.days[0],item=day.concepts[0];
  const source={course:c.id,day:day.num,item:item.id,heading:item.title};
  const result=conceptDestinations([c],[{...source,kind:"Video"},{...source,kind:"Reading"},{...source,course:"unavailable"},{...source,item:""}],"test-concept");
  assert.equal(result.length,2);assert.equal(result[0].topicId,item.id);assert.equal(result[1].topicId,undefined);
  assert.ok(result.every(x=>x.conceptIds.includes("test-concept")));
  assert.equal(conceptDestinations([c],[source],"topic:unreviewed free phrase")[0].conceptIds.includes("topic:unreviewed free phrase"),false);
});

test("source links contain exact stable Learn position and no raw resource URL",()=>{
  const c=catalog.courses.find(c=>c.plan),d=c.plan.days[0],x=d.concepts[0];
  const context=sectionContext(c,c.plan,d,{id:x.id,concept:x});
  const ref=sourceReference(context,d.num,{index:1,label:"PDF source",page:83});
  const u=new URL(ref.sourceUrl);
  assert.equal(u.origin,"https://learn.societyofmind.co");
  assert.equal(u.pathname,"/c++/");
  assert.equal(u.searchParams.get("course"),c.id);
  assert.equal(u.searchParams.get("item"),x.id);
  assert.equal(u.searchParams.get("source"),"1");
  assert.equal(u.searchParams.get("notePage"),"83");
  assert.equal(u.hash,"#/day/"+d.num);
  assert.equal(parseStudyTime("12:34"),754);assert.equal(parseStudyTime("01:02:03"),3723);
  for(const bad of ["-1","2:99","javascript:alert(1)","x","1.5","9999999"])assert.equal(parseStudyTime(bad),null);
  assert.equal(sourceReference(context,d.num,{page:100001}).sourcePage,undefined);
});
