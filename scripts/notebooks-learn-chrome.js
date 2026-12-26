 // Embedded chrome: two bars, everything else belongs to the page. The same
 // control instances are kept (no duplicate state); occasional ones open in a
 // panel over the page.
 const head=document.querySelector('.dochead'),drawingTools=document.querySelector('nav[aria-label="Drawing tools"]');
 document.querySelector('.top').hidden=true;$('back').hidden=true;
 for(const child of [...$('cloudOpen').childNodes])if(child.nodeType===3)child.textContent=' Storage';
 head.prepend($('libraryToggle'),$('prev'),$('pageLabel'),$('next'),$('addPage'),$('sectionPicker'));
 const options=el('div',undefined,{id:'pageOptions',class:'page-options',role:'group','aria-label':'Page options'});options.hidden=true;drawingTools.after(options);
 const row=(...items)=>{const r=el('div',undefined,{class:'page-options-row'});r.append(...items);options.append(r);};
 const kinds=document.querySelector('nav[aria-label="Page and study tools"]');
 options.append($('courseContext'));
 row($('exportPDF'),$('docActions'),$('pages'),$('cloudOpen'),$('networkState'));
 row($('addSection'),$('sectionTemplates'),$('sectionOptions'));
 options.append(kinds);kinds.append($('moreTools'));$('moreTools').textContent='All tools';
 $('docActions').replaceChildren('Notebook options');$('sectionOptions').textContent='Section options';
 const optionsToggle=button('⋯',()=>showOptions(options.hidden));optionsToggle.id='pageOptionsToggle';optionsToggle.setAttribute('aria-label','More tools');optionsToggle.title='More tools';optionsToggle.setAttribute('aria-expanded','false');optionsToggle.setAttribute('aria-controls','pageOptions');
 const showOptions=on=>{options.hidden=!on;optionsToggle.setAttribute('aria-expanded',String(on));};
 drawingTools.append($('insertText'),optionsToggle);
 // Pen settings stay open while they are adjusted; an action closes the panel.
 options.addEventListener('click',e=>{if(e.target.closest('button'))showOptions(false);});
 document.addEventListener('pointerdown',e=>{if(!options.hidden&&!options.contains(e.target)&&!optionsToggle.contains(e.target))showOptions(false);},true);
 options.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();showOptions(false);optionsToggle.focus();}});
 // Handwriting recognition is switched off in Learn.
 $('cleanInk').hidden=true;
