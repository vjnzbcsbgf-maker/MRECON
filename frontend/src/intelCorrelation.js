const IPV4=/\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const DOMAIN=/\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\b/gi;
const HASH=/\b(?:[a-f0-9]{64}|[a-f0-9]{40}|[a-f0-9]{32})\b/gi;
const URL=/https?:\/\/[^\s<>"']+/gi;
function validIp(value){const parts=value.split(".").map(Number);return parts.length===4&&parts.every(n=>Number.isInteger(n)&&n>=0&&n<=255)}
export function correlateIndicators({assets=[],observations=[]}={}){
  const found=new Map();
  const rows=[
    ...assets.map(x=>({id:"asset:"+x.id,caseId:null,source:"Asset inventory",kind:"ASSET",text:[x.identifier,x.label,x.notes].join(" ")})),
    ...observations.map(x=>({id:"observation:"+x.id,caseId:x.case_id||null,source:x.source_name||"Unattributed",kind:x.kind||"OBSERVATION",text:[x.title,x.details].join(" ")}))
  ];
  for(const row of rows){
    const candidates=[];
    for(const match of row.text.match(URL)||[]){try{const host=new URL(match.replace(/[),.;]+$/,"")).hostname.toLowerCase();if(host)candidates.push(["DOMAIN",host])}catch{}}
    for(const match of row.text.match(HASH)||[])candidates.push([match.length===64?"SHA-256":match.length===40?"SHA-1":"MD5",match.toLowerCase()]);
    for(const match of row.text.match(IPV4)||[])if(validIp(match))candidates.push(["IPv4",match]);
    for(const match of row.text.match(DOMAIN)||[])candidates.push(["DOMAIN",match.toLowerCase()]);
    for(const [type,value] of candidates){
      const key=type+":"+value;
      if(!found.has(key))found.set(key,{type,value,records:[]});
      const entry=found.get(key);
      if(!entry.records.some(x=>x.id===row.id))entry.records.push({id:row.id,caseId:row.caseId,source:row.source,kind:row.kind});
    }
  }
  return [...found.values()].sort((a,b)=>b.records.length-a.records.length||a.type.localeCompare(b.type)||a.value.localeCompare(b.value));
}
