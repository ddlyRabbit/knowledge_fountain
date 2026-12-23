// Test-only pack with one MCQ and one numerical question per day. Use stable
// day IDs from the actual course shape; never publish these as course content.
async function fixturePack(course) {
  const {prepareQuizPack}=await import("../quiz.mjs");
  return prepareQuizPack({schemaVersion:1,courseId:course.id,days:course.plan.days.map(d=>({
    day:d.num,dayId:d.n,durationSeconds:900,questions:[
      {id:"fixture-q"+d.num+"a",type:"mcq",prompt:"Fixture: which choice is correct?",options:["Alpha","Bravo","Charlie","Delta"].map((text,i)=>({id:"o"+i,text})),correctOption:"o1",explanation:"Fixture explanation: Bravo is correct.",source:{label:"Day reading",url:"https://example.com/fixture"},concepts:["compilation"]},
      {id:"fixture-q"+d.num+"b",type:"numeric",prompt:"Fixture: calculate 2.5 × 4.",answer:10,tolerance:.01,units:"m",explanation:"2.5 × 4 = 10 m.",source:{label:"Worked example",url:"https://example.com/example"},concepts:["linear"]}
    ]
  }))},{courseId:course.id,expectedDays:course.plan.days});
}
module.exports={fixturePack};
