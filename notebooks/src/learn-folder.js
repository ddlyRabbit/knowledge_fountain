// Course notebooks live in one "Learn" folder of the learner's own library.
// It is made with the first course notebook, never before. A fixed id lets
// every device agree on the same folder; a notebook the learner has moved, and
// a Learn folder the learner has deleted, are left alone.
import {reduceFolders} from './folder-model.js';
export const LEARN_FOLDER='folder-learn';
export async function fileCourseNotebook(library,id,binding){
 const doc=await library.get(id);
 if(!doc?.course||doc.deleted||doc.trashed||doc.locked||doc.folderId!==undefined||doc.study?.folder)return false;
 if(reduceFolders(await library.folderEvents(binding)).find(f=>f.id===LEARN_FOLDER)?.deleted)return false;
 await library.changeFolder(binding,'create',{id:LEARN_FOLDER,name:'Learn'});
 await library.setDocumentFolder(id,LEARN_FOLDER,{binding,lockTokens:doc.lockTokens||[]});return true;
}
