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
export const studyDriveAdapter=Object.freeze({
  listConnections:()=>host().adapter.listConnections(),
  listPrivate:(...a)=>host().adapter.listPrivate(...a),
  readPrivate:(...a)=>host().adapter.readPrivate(...a),
  uploadPrivate:(...a)=>host().adapter.uploadPrivate(...a),
  connect:(...a)=>host().adapter.connect(...a),
  disconnect:(...a)=>host().adapter.disconnect(...a)
});
export const driveSessionStatus=()=>host().driveSessionStatus();
export const connectDrive=(options)=>host().connectDrive(options);
export const disconnectDrive=()=>host().disconnectDrive();
export const loadGoogle=()=>host().loadGoogle();
