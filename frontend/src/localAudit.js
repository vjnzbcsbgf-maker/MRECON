const SALT_KEY="mrecon.audit.salt.v1";
const DATA_KEY="mrecon.audit.cipher.v1";
const INFO=new TextEncoder().encode("MRECON local audit AES-256-GCM v1");
const encoder=new TextEncoder(),decoder=new TextDecoder();

async function deriveKey(apiKey,salt){
  if(!globalThis.crypto?.subtle)throw new Error("Web Crypto requiere HTTPS o localhost; abre MRECON mediante Tailscale Serve HTTPS.");
  const material=await crypto.subtle.importKey("raw",encoder.encode(apiKey),"HKDF",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt,info:INFO},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
function getSalt(){
  let value=localStorage.getItem(SALT_KEY);
  if(!value){const bytes=crypto.getRandomValues(new Uint8Array(16));value=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");localStorage.setItem(SALT_KEY,value);}
  return Uint8Array.from(value.match(/.{2}/g)||[],x=>parseInt(x,16));
}
async function decryptLog(key){
  if(!globalThis.crypto?.subtle)throw new Error("Web Crypto requiere HTTPS o localhost; abre MRECON mediante Tailscale Serve HTTPS.");
  const packed=localStorage.getItem(DATA_KEY);
  if(!packed)return [];
  const bytes=Uint8Array.from(atob(packed),c=>c.charCodeAt(0));
  if(bytes.length<13)throw new Error("Local audit ciphertext is invalid");
  const iv=bytes.slice(0,12),cipher=bytes.slice(12);
  const aes=await deriveKey(key,getSalt());
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv},aes,cipher);
  const value=JSON.parse(decoder.decode(plain));
  return Array.isArray(value)?value:[];
}
async function encryptLog(key,entries){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const aes=await deriveKey(key,getSalt());
  const cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},aes,encoder.encode(JSON.stringify(entries.slice(-1000)))));
  const packed=new Uint8Array(iv.length+cipher.length);packed.set(iv);packed.set(cipher,iv.length);
  let binary="";for(const byte of packed)binary+=String.fromCharCode(byte);
  localStorage.setItem(DATA_KEY,btoa(binary));
}
export async function readLocalAudit(apiKey){return decryptLog(apiKey);}
export async function appendLocalAudit(apiKey,entry){
  try{const entries=await decryptLog(apiKey);entries.push({...entry,id:crypto.randomUUID(),at:new Date().toISOString()});await encryptLog(apiKey,entries);return entries;}
  catch(error){throw new Error("No se pudo actualizar la bitácora local cifrada: "+error.message);}
}
