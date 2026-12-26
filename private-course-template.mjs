export const SAMPLE_MANIFEST={
 schemaVersion:1,title:"Introduction to Python",description:"Learn by solving small programming exercises.",mark:"Py",topics:["Variables","Functions"],
 assets:[],
 days:[{title:"Variables and functions",concepts:[{title:"Python basics",read:{title:"Python tutorial",url:"https://docs.python.org/3/tutorial/introduction.html"}}],depth:[],build:[{title:"Build a calculator",instructions:"Write functions for addition and subtraction. Test negative numbers and zero."}],problems:[{title:"Compare numbers",instructions:"Return the larger of two inputs."}],quiz:{durationSeconds:600,questions:[{id:"d1-q1",type:"mcq",prompt:"What does def introduce in Python?",options:[{id:"a",text:"A function definition"},{id:"b",text:"A comment"},{id:"c",text:"A loop"},{id:"d",text:"A list"}],correctOption:"a",explanation:"The def keyword starts a function definition.",source:{label:"Python tutorial",url:"https://docs.python.org/3/tutorial/controlflow.html"},concepts:["Functions"]}]}}]
};
export const AI_PROMPT=`Build a course for my personal study with the topic, background level, length and learning goals I describe next. Output a downloadable ZIP for Society of Mind Learn, not source code for an app.

ZIP format, schemaVersion 1:
- One manifest.json at the archive root; UTF-8 JSON (no Markdown fences).
- Optional PDFs only under pdfs/ with safe ASCII filenames, e.g. pdfs/lesson-1.pdf. Include only PDFs I am authorized to use. No executable files, scripts, nested ZIPs, HTML files, symlinks, encryption or other extensions. Use normal ZIP Store or Deflate, not ZIP64; max ZIP 64 MiB, expanded files total 128 MiB, each PDF max 32 MiB, max 32 PDFs.
- Use exactly the JSON keys from the example and JSON schema below. Up to 100 days, in teaching order. Every day has title, concepts, depth, build, problems. Empty arrays are OK, but every day needs at least one learning activity. concepts: title plus read and/or watch; read may be {title,url} or {title,asset,page}, watch is {title,url}. Use HTTPS public source links, preferably official. For depth, use {asset,title,page}, referring to the ID of a declared PDF asset; pages are 1-based. For build, at most one {title,instructions,url?}, problems any bounded list of the same. Write precise independent instructions in plain text; no HTML. 
- assets[]: {id,title,path}, unique IDs using lowercase letters/digits/hyphen, and path exactly matching an included PDF file. Every referenced PDF must exist. Don't include other files or scripts. For coding, link to official materials or explain the exercise in plain text. 
- Optional timed quiz: if included, include one for every day, 5–60 minutes (durationSeconds 300–3600), 1–25 questions/day. Provide unique question IDs across all days, exact answer key, explanation and source, concepts[]; MCQ needs exactly four {id,text} options and correctOption; numeric needs answer (number), tolerance (nonnegative number) and units (string). Verify each answer. Don't invent source links. 
- Top-level title, description, mark (max 8 chars), topics[] and assets[]. Do not include author credentials, private data, tokens or permissions in the course.
- Validate the ZIP against the schema and verify all paths and PDF pages before returning it. I will upload the ZIP from my device/Google Drive and preview it before confirming import. It remains my private course in my own Drive.

Use this example as a structural reference:
${JSON.stringify(SAMPLE_MANIFEST,null,2)}

My learning request: [Describe the topic, prior knowledge, goals and available time here]`;
export const COURSE_SCHEMA={
 "$schema":"https://json-schema.org/draft/2020-12/schema",title:"Society of Mind private course manifest v1",type:"object",additionalProperties:false,
 required:["schemaVersion","title","description","mark","topics","assets","days"],
 properties:{schemaVersion:{const:1},title:{type:"string",minLength:1,maxLength:100},description:{type:"string",minLength:1,maxLength:500},mark:{type:"string",minLength:1,maxLength:8},topics:{type:"array",minItems:1,maxItems:20,uniqueItems:true,items:{type:"string",minLength:1,maxLength:80}},assets:{type:"array",maxItems:32,items:{$ref:"#/$defs/asset"}},days:{type:"array",minItems:1,maxItems:100,items:{$ref:"#/$defs/day"}}},
 $defs:{
  asset:{type:"object",additionalProperties:false,required:["id","title","path"],properties:{id:{type:"string",pattern:"^[a-z][a-z0-9-]{0,39}$"},title:{type:"string",minLength:1,maxLength:180},path:{type:"string",pattern:"^pdfs/[A-Za-z0-9][A-Za-z0-9_.-]*\\.pdf$"}}},
  link:{type:"object",additionalProperties:false,required:["title","url"],properties:{title:{type:"string",minLength:1,maxLength:240},url:{type:"string",format:"uri",pattern:"^https://",maxLength:2048}}},
  pdf:{type:"object",additionalProperties:false,required:["asset","title","page"],properties:{asset:{type:"string",pattern:"^[a-z][a-z0-9-]{0,39}$"},title:{type:"string",minLength:1,maxLength:240},page:{type:"integer",minimum:1,maximum:10000}}},
  concept:{type:"object",additionalProperties:false,required:["title"],anyOf:[{required:["read"]},{required:["watch"]}],properties:{title:{type:"string",minLength:1,maxLength:160},read:{oneOf:[{$ref:"#/$defs/link"},{$ref:"#/$defs/pdf"}]},watch:{$ref:"#/$defs/link"}}},
  activity:{type:"object",additionalProperties:false,required:["title","instructions"],properties:{title:{type:"string",minLength:1,maxLength:80},instructions:{type:"string",minLength:1,maxLength:10000},url:{type:"string",pattern:"^https://",format:"uri",maxLength:2048}}},
  question:{type:"object",required:["id","type","prompt","explanation","source","concepts"],properties:{id:{type:"string",pattern:"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$"},type:{enum:["mcq","numeric"]},prompt:{type:"string",minLength:1,maxLength:4000},explanation:{type:"string",minLength:1,maxLength:6000},source:{type:"object",additionalProperties:false,required:["label","url"],properties:{label:{type:"string",minLength:1,maxLength:240},url:{type:"string",pattern:"^https://",format:"uri",maxLength:2048}}},concepts:{type:"array",minItems:1,maxItems:12,uniqueItems:true,items:{type:"string",minLength:1,maxLength:128}}},
  oneOf:[{properties:{type:{const:"mcq"},options:{type:"array",minItems:4,maxItems:4,items:{type:"object",additionalProperties:false,required:["id","text"],properties:{id:{type:"string"},text:{type:"string",minLength:1,maxLength:2000}}}},correctOption:{type:"string"}},required:["options","correctOption"]},{properties:{type:{const:"numeric"},answer:{type:"number"},tolerance:{type:"number",minimum:0},units:{type:"string",maxLength:80}},required:["answer","tolerance","units"]}],unevaluatedProperties:false},
  quiz:{type:"object",additionalProperties:false,required:["durationSeconds","questions"],properties:{durationSeconds:{type:"integer",minimum:300,maximum:3600},questions:{type:"array",minItems:1,maxItems:25,items:{$ref:"#/$defs/question"}}}},
  day:{type:"object",additionalProperties:false,required:["title","concepts","depth","build","problems"],properties:{title:{type:"string",minLength:1,maxLength:160},concepts:{type:"array",maxItems:30,items:{$ref:"#/$defs/concept"}},depth:{type:"array",maxItems:32,items:{$ref:"#/$defs/pdf"}},build:{type:"array",maxItems:1,items:{$ref:"#/$defs/activity"}},problems:{type:"array",maxItems:50,items:{$ref:"#/$defs/activity"}},quiz:{$ref:"#/$defs/quiz"}}}
 }
};
export async function exampleZip(){
 const {crc32}=await import("./private-course-zip.mjs"),e=new TextEncoder(),name=e.encode("manifest.json"),body=e.encode(JSON.stringify(SAMPLE_MANIFEST,null,2)),crc=crc32(body),local=30+name.length+body.length,central=46+name.length;
 const out=new Uint8Array(local+central+22),d=new DataView(out.buffer),w16=(o,v)=>d.setUint16(o,v,true),w32=(o,v)=>d.setUint32(o,v,true);
 w32(0,0x04034b50);w16(4,20);w16(6,0x0800);w32(14,crc);w32(18,body.length);w32(22,body.length);w16(26,name.length);out.set(name,30);out.set(body,30+name.length);
 w32(local,0x02014b50);w16(local+4,20);w16(local+6,20);w16(local+8,0x0800);w32(local+16,crc);w32(local+20,body.length);w32(local+24,body.length);w16(local+28,name.length);out.set(name,local+46);
 const end=local+central;w32(end,0x06054b50);w16(end+8,1);w16(end+10,1);w32(end+12,central);w32(end+16,local);return out;
}
// What the learner copies: complete on its own, with nothing to attach.
export const COURSE_PROMPT=AI_PROMPT+"\n\nJSON schema for manifest.json:\n"+JSON.stringify(COURSE_SCHEMA);
