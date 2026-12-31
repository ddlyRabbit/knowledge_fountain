 // The shared Notebooks workspace as it is, inside Learn's panel. Learn draws
 // its own few buttons over the free end of the first row (--host-actions).
 // Handwriting recognition is switched off in Learn; recording stays in Notebooks.
 $('cleanInk').hidden=true;$('addMeeting').classList.add('learn-hidden');
 document.querySelector('.asidehead').after($('courseContext'));
 {const row=el('div',undefined,{class:'learn-insert','data-tab':'insert'}),groups=[...document.querySelectorAll('.bar>.group[data-tab=insert]')];groups[0].before(row);row.append(...groups);}
 // Lesson sources saved from Learn stay readable, beside the lesson's name.
 $('studyOpen').textContent='Saved sources';$('studyOpen').className='link';$('courseContext').after($('studyOpen'));
 // Reconnect or turn off notebook sync, from the library.
 $('cloudOpen').textContent='Google Drive';$('cloudOpen').className='link';document.querySelector('#library footer').prepend($('cloudOpen'));
 $('insertTable').after(button('Space',()=>spaceTool.start(),'learn-space'));{const b=document.querySelector('.learn-space');b.id='insertSpace';b.title='Add space between two pieces of content';b.addEventListener('pointerdown',e=>e.preventDefault());}
 // The private-course PDF dialog owns the buttons in its title bar.
 // Only that host sends open-pdf. Leave the study notebook's pen settings alone.
 window.addEventListener('message',function startPdf(event){
  if(event.origin!==location.origin||event.source!==window.parent||event.data?.type!=='som-notebooks:open-pdf')return;
  window.removeEventListener('message',startPdf);
  stylusOnly=true;penPresent=false;
  const area=$('pageArea');
  let locked=false,swipe=null;
  function reportPdfTools(){
   if(currentPrivatePdf)hostSend({type:'som-learn:pdf-tools',continuous:continuous.enabled,lock:locked,finger:!stylusOnly&&!penPresent,writable:canEditWorkspace()});
  }
  const pdfState=new MutationObserver(reportPdfTools);
  pdfState.observe(area,{attributes:true,attributeFilter:['class','aria-busy']});
  window.addEventListener('message',safe(async event=>{
   if(event.origin!==location.origin||event.source!==window.parent)return;
   if(event.data?.type!=='som-learn:pdf-toggle'||!currentPrivatePdf||viewRefreshBlocked())return;
   switch(event.data.action){
    case 'lock':
     locked=!locked;
     area.style.overflowX=locked?'hidden':'';
     break;
    case 'finger':
     if(!canEditWorkspace())return;
     stylusOnly=!stylusOnly&&!penPresent;penPresent=false;
     if(!stylusOnly&&tool==='pan')selectTool('pen');
     break;
    case 'continuous': {
     const left=area.scrollLeft;
     await toggleContinuous();
     if(locked)area.scrollLeft=left;
     break;
    }
    default:return;
   }
   reportPdfTools();
  }));
  area.addEventListener('pointerdown',e=>{
   if(!currentPrivatePdf)return;
   if(e.pointerType==='pen')queueMicrotask(reportPdfTools);
   if(e.pointerType!=='touch'||!e.isPrimary){swipe=null;return;}
   if(e.target.closest('.continuous-preview')&&(stylusOnly||penPresent)){e.stopPropagation();return;}
   if(e.target===canvas&&!continuous.enabled&&(stylusOnly||penPresent||tool==='pan'))swipe=e;
  },true);
  area.addEventListener('pointermove',e=>{
   if(locked&&panStart&&activePointer===e.pointerId&&currentPrivatePdf)panStart.x=e.clientX;
  },true);
  area.addEventListener('pointercancel',()=>{swipe=null;},true);
  area.addEventListener('pointerup',e=>{
   const start=swipe;swipe=null;
   if(!start||start.pointerId!==e.pointerId||!panStart||e.timeStamp-start.timeStamp>600)return;
   const dx=e.clientX-start.clientX;
   if(Math.abs(dx)>=Math.max(44,Math.min(96,area.clientWidth*.13))&&Math.abs(dx)>=Math.abs(e.clientY-start.clientY)*1.6){
    requestAnimationFrame(safe(()=>step(dx<0?1:-1)));
   }
  },true);
 });
