// Trusted same-origin embedded editor bridge. Only capability methods cross
// the frame boundary. No tokens, OAuth responses or account credentials.
function host(){
  try{
    if(window.parent===window||window.parent.location.origin!==window.location.origin)throw Error();
    const h=window.parent.__somStudyDriveHost;
    if(h?.adapter&&typeof h.driveSessionStatus==="function")return h;
  }catch{}
  throw Error("Open study notebooks from Learn and connect Google Drive first.");
}
// A page opened before an update has a host without the newer methods; the sync
// then keeps to the earlier small files, which every version reads.
const optional=name=>{try{return typeof host().adapter[name]==="function"?(...a)=>host().adapter[name](...a):undefined;}catch{return undefined;}};
export const studyDriveAdapter=Object.freeze({
  listConnections:()=>host().adapter.listConnections(),
  listPrivate:(...a)=>host().adapter.listPrivate(...a),
  readPrivate:(...a)=>host().adapter.readPrivate(...a),
  uploadPrivate:(...a)=>host().adapter.uploadPrivate(...a),
  get removePrivate(){return optional("removePrivate");},
  get arrangePrivate(){return optional("arrangePrivate");},
  connect:(...a)=>host().adapter.connect(...a),
  disconnect:(...a)=>host().adapter.disconnect(...a)
});
export const driveSessionStatus=()=>host().driveSessionStatus();
export const connectDrive=(options)=>host().connectDrive(options);
export const disconnectDrive=()=>host().disconnectDrive();
export const loadGoogle=()=>host().loadGoogle();
