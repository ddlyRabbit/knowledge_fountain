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
