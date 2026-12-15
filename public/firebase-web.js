// Load the public web app identity only when the production dashboard opens.
// Authentication and the server-side admin claim govern data access.
export async function loadFirebaseConfig(){
 const response=await fetch('/__/firebase/init.json',{
  credentials:'omit',cache:'no-store',redirect:'error',
  headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)
 });
 if(!response.ok)throw Error('Firebase configuration unavailable.');
 const {apiKey,projectId,appId,authDomain}=await response.json();
 if(projectId!=='theknotcapacity'||authDomain!=='theknotcapacity.firebaseapp.com'||
    typeof appId!=='string'||!appId.startsWith('1:282497310094:web:')||
    typeof apiKey!=='string'||!apiKey.trim()){
  throw Error('Unexpected Firebase project configuration.');
 }
 return {apiKey,projectId,appId,authDomain};
}
