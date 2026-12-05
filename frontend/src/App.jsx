import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {Activity,Globe2,Shield,Radio,Search,Plus,RefreshCw,FileText,Network,Crosshair,Database,MapPin,LockKeyhole,ExternalLink,AlertTriangle} from "lucide-react";

const API="/api/v1";
const NAV=[["Overview",Activity],["GEOINT",Globe2],["OSINT",Search],["Asset inventory",Network],["Threat intel",Shield],["Case files",FileText],["Sources",Database]];
const stamp=(v)=>v?new Date(v).toLocaleString():"—";
function Badge({children,good=false}){return <span className={"tag "+(good?"good":"")}>{children}</span>}
function Metric({label,value,Icon}){return <div className="metric"><div className="metricicon"><Icon size={17}/></div><div><small>{label}</small><strong>{value??"—"}</strong></div></div>}
function Field({label,children}){return <label className="field"><span>{label}</span>{children}</label>}
function MapView({rows,onPick}) {
 const el=useRef(null),map=useRef(null),pins=useRef([]);
 const [tileError,setTileError]=useState(false);
 useEffect(()=>{
  if(!el.current||map.current)return;
  const m=new maplibregl.Map({
   container:el.current,
   style:{version:8,sources:{osm:{type:"raster",tiles:["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],tileSize:256,attribution:"© OpenStreetMap contributors"}},layers:[{id:"osm",type:"raster",source:"osm"}]},
   center:[0,18],zoom:1.35,minZoom:1,maxZoom:18,renderWorldCopies:false
  });
  m.addControl(new maplibregl.NavigationControl({showCompass:true}),"top-right");
  m.addControl(new maplibregl.FullscreenControl(),"top-right");
  m.addControl(new maplibregl.ScaleControl({maxWidth:110,unit:"metric"}),"bottom-left");
  m.on("error",()=>setTileError(true));
  m.on("load",()=>setTileError(false));
  map.current=m;
  return ()=>{pins.current.forEach(p=>p.remove());pins.current=[];m.remove();map.current=null};
 },[]);
 useEffect(()=>{
  if(!map.current)return;
  pins.current.forEach(p=>p.remove());pins.current=[];
  const valid=rows.filter(x=>Number.isFinite(Number(x.latitude))&&Number.isFinite(Number(x.longitude))&&x.latitude!==null&&x.longitude!==null);
  valid.forEach(x=>{
   const marker=new maplibregl.Marker({color:"#dce3eb"})
    .setLngLat([Number(x.longitude),Number(x.latitude)])
    .setPopup(new maplibregl.Popup({offset:18,maxWidth:"280px"}).setText(x.title||"Recorded observation"))
    .addTo(map.current);
   pins.current.push(marker);
  });
  if(valid.length===1){
   map.current.easeTo({center:[Number(valid[0].longitude),Number(valid[0].latitude)],zoom:8,duration:500});
  } else if(valid.length>1){
   const bounds=new maplibregl.LngLatBounds();
   valid.forEach(x=>bounds.extend([Number(x.longitude),Number(x.latitude)]));
   map.current.fitBounds(bounds,{padding:{top:70,bottom:70,left:70,right:70},maxZoom:10,duration:500});
  }
 },[rows]);
 return <div className="mapbox">
  <div className="mapcanvas" ref={el}/>
  {tileError&&<div className="mapnotice" role="status">Basemap temporarily unavailable. Recorded coordinates remain saved.</div>}
  <div className="maplegend"><span>● Analyst-entered coordinates · {rows.length} records</span><span>© OpenStreetMap</span></div>
 </div>
}
function CaseRows({rows,onStatus,detail=false}){return <div className="case-list">{rows.map(c=><div className="case-row" key={c.id}><FileText size={15}/><div className="case-info"><b>{c.title}</b><small>{c.category} · {stamp(c.updated_at)}</small>{detail&&c.summary&&<p>{c.summary}</p>}</div><select value={c.status} onChange={e=>onStatus(c,e.target.value)}><option>OPEN</option><option>ACTIVE</option><option>CLOSED</option></select></div>)}{!rows.length&&<p className="empty">No records yet.</p>}</div>}
export default function App(){
 const [key,setKey]=useState(sessionStorage.getItem("mrecon_api_key")||""),[auth,setAuth]=useState(!!sessionStorage.getItem("mrecon_api_key"));
 const [tab,setTab]=useState("Overview"),[overview,setOverview]=useState(null),[cases,setCases]=useState([]),[sources,setSources]=useState([]),[obs,setObs]=useState([]),[assets,setAssets]=useState([]),[events,setEvents]=useState([]),[error,setError]=useState(""),[modal,setModal]=useState(""),[search,setSearch]=useState("");
 const [caseF,setCaseF]=useState({title:"",category:"GENERAL",summary:""});
 const [sourceF,setSourceF]=useState({name:"",kind:"OTHER",url:"",reliability:"UNASSESSED",notes:""});
 const [obsF,setObsF]=useState({case_id:"",source_id:"",kind:"GEOINT",title:"",details:"",latitude:"",longitude:"",confidence:"UNASSESSED"});
 const [assetF,setAssetF]=useState({label:"",asset_type:"DOMAIN",identifier:"",scope:"OWNED",notes:""});
 const headers=useMemo(()=>({"X-MRECON-Key":key,"Content-Type":"application/json"}),[key]);
 const api=useCallback(async(path,options={})=>{const res=await fetch(API+path,{...options,headers:{...headers,...options.headers}});if(!res.ok){let message="Request failed";try{message=(await res.json()).detail||message}catch{}throw Error(message)}return res.json()},[headers]);
 const load=useCallback(async()=>{if(!key)return;try{const values=await Promise.all([api("/overview"),api("/cases"),api("/sources"),api("/observations"),api("/assets"),api("/events")]);setOverview(values[0]);setCases(values[1]);setSources(values[2]);setObs(values[3]);setAssets(values[4]);setEvents(values[5]);setError("")}catch(e){setError(e.message);if(e.message==="Unauthorized"){sessionStorage.removeItem("mrecon_api_key");setAuth(false)}}},[api,key]);
 useEffect(()=>{if(auth)load()},[auth,load]);
 const geo=obs.filter(x=>x.latitude!==null&&x.longitude!==null);
 const caseRows=cases.filter(c=>(c.title+" "+c.summary+" "+c.category).toLowerCase().includes(search.toLowerCase()));
 function unlock(e){e.preventDefault();sessionStorage.setItem("mrecon_api_key",key);setAuth(true)}
 async function save(e,path,data,reset){e.preventDefault();try{await api(path,{method:"POST",body:JSON.stringify(data)});reset();setModal("");await load()}catch(err){setError(err.message)}}
 async function status(c,value){try{await api("/cases/"+c.id,{method:"PATCH",body:JSON.stringify({status:value})});load()}catch(e){setError(e.message)}}
 const newType=tab==="Sources"?"source":tab==="Asset inventory"?"asset":["GEOINT","OSINT","Threat intel"].includes(tab)?"observation":"case";
 return <div className="shell">
 <aside className="sidebar"><div className="brand"><div className="brandmark"><Crosshair size={21}/></div><div><b>MRECON</b><small>INTELLIGENCE PLATFORM</small></div></div><div className="navlabel">ANALYST WORKSPACE</div><nav>{NAV.map(([n,I])=><button key={n} className={"navitem "+(tab===n?"selected":"")} onClick={()=>setTab(n)}><I size={16}/><span>{n}</span></button>)}</nav><div className="sidebottom"><div className="secure"><LockKeyhole size={14}/> PRIVATE INSTANCE</div><small>ARM64 READY · MRECON 0.2</small><small>SOURCE-ATTRIBUTED DATA</small></div></aside>
 <main className="main"><header className="topbar"><div className="crumb">MRECON <span>/</span> {tab.toUpperCase()}</div><div className="topright"><span className="status"><i/> {auth?"API CONNECTED":"LOCKED"}</span><button className="iconbtn" onClick={load}><RefreshCw size={15}/></button><button className="iconbtn" onClick={()=>{sessionStorage.removeItem("mrecon_api_key");setAuth(false);setKey("")}}><LockKeyhole size={15}/></button></div></header>
 <section className="content"><div className="heading"><div><div className="eyebrow">INTELLIGENCE • RECONNAISSANCE • ANALYSIS</div><h1>{tab==="Overview"?"Operations overview":tab}</h1><p>Verified sources. Traceable observations. Analyst-controlled workflows.</p></div><div className="heading-actions">{auth&&<button className="secondary" onClick={()=>setModal("observation")}><MapPin size={14}/> RECORD FINDING</button>}<button className="primary" onClick={()=>setModal(newType)}><Plus size={15}/> NEW {newType.toUpperCase()}</button></div></div>
 {!auth?<form className="keybox" onSubmit={unlock}><Shield size={24}/><h3>Secure analyst workspace</h3><p>Enter the API key configured in the server environment. It remains in this browser session only.</p><input type="password" minLength="24" required value={key} onChange={e=>setKey(e.target.value)} placeholder="MRECON API key"/><button className="primary">UNLOCK WORKSPACE</button></form>:<>
 {error&&<div className="error"><AlertTriangle size={14}/>{error}<button onClick={()=>setError("")}>DISMISS</button></div>}
 {tab==="Overview"&&<><div className="metrics"><Metric label="CASE FILES" value={overview?.cases_total} Icon={FileText}/><Metric label="REGISTERED SOURCES" value={overview?.sources_total} Icon={Database}/><Metric label="OBSERVATIONS" value={overview?.observations_total} Icon={Activity}/><Metric label="CATALOGUED ASSETS" value={overview?.assets_total} Icon={Network}/></div><div className="dashgrid"><section className="panel"><div className="panelhead"><div><span className="eyebrow">GLOBAL SITUATIONAL VIEW</span><h2>Geospatial intelligence</h2></div><Badge>{geo.length} MAPPED RECORDS</Badge></div><MapView rows={geo}/></section><section className="panel"><div className="panelhead"><div><span className="eyebrow">RECENT ACTIVITY</span><h2>Operations log</h2></div><Badge good>AUDIT TRAIL</Badge></div><div className="activity-list">{events.slice(0,10).map(e=><div className="activity-row" key={e.id}><i/><div><b>{e.message}</b><small>{stamp(e.created_at)}</small></div></div>)}{!events.length&&<p className="empty">No activity recorded yet.</p>}</div></section></div><div className="bottomgrid"><section className="panel"><div className="panelhead"><div><span className="eyebrow">CASE MANAGEMENT</span><h2>Recent case files</h2></div><button className="textbtn" onClick={()=>setTab("Case files")}>VIEW ALL ↗</button></div><CaseRows rows={cases.slice(0,6)} onStatus={status}/></section><section className="panel"><div className="panelhead"><div><span className="eyebrow">SYSTEM STATUS</span><h2>Core services</h2></div><Badge good>NOMINAL</Badge></div><div className="service-row"><i/>API service <b>ONLINE</b></div><div className="service-row"><i/>SQLite datastore <b>ONLINE</b></div><div className="service-row"><i/>Map tile provider <b className="muted">EXTERNAL</b></div><p className="disclaimer">Basemap tiles require internet connectivity.</p></section></div></>}
 {tab==="GEOINT"&&<section className="panel fullpanel"><div className="panelhead"><div><span className="eyebrow">GEOSPATIAL ANALYSIS</span><h2>Recorded location intelligence</h2></div><Badge>{geo.length} GEO-RECORDS</Badge></div><MapView rows={geo}/><ObservationRows rows={obs.filter(x=>x.latitude!==null&&x.longitude!==null)}/></section>}
 {tab==="OSINT"&&<section className="panel fullpanel"><div className="panelhead"><div><span className="eyebrow">OPEN-SOURCE RESEARCH</span><h2>Evidence & observations</h2></div><Badge>{obs.filter(x=>x.kind==="OSINT"||x.kind==="NOTE").length} RECORDS</Badge></div><ObservationRows rows={obs.filter(x=>x.kind==="OSINT"||x.kind==="NOTE")}/></section>}
 {tab==="Threat intel"&&<section className="panel fullpanel"><div className="panelhead"><div><span className="eyebrow">THREAT INTELLIGENCE</span><h2>Analyst-reported observations</h2></div><Badge>{obs.filter(x=>x.kind==="THREAT").length} RECORDS</Badge></div><ObservationRows rows={obs.filter(x=>x.kind==="THREAT")}/><p className="disclaimer">Manual, source-attributed records. No unverified live feed data is fabricated.</p></section>}
 {tab==="Asset inventory"&&<section className="panel fullpanel"><div className="panelhead"><div><span className="eyebrow">AUTHORIZED ASSET REGISTER</span><h2>Asset inventory</h2></div><Badge>{assets.length} ASSETS</Badge></div><div className="tablewrap"><table><thead><tr><th>LABEL</th><th>TYPE</th><th>IDENTIFIER</th><th>SCOPE</th><th>UPDATED</th></tr></thead><tbody>{assets.map(a=><tr key={a.id}><td>{a.label}</td><td>{a.asset_type}</td><td className="mono">{a.identifier}</td><td><Badge good={a.scope==="OWNED"}>{a.scope}</Badge></td><td>{stamp(a.updated_at)}</td></tr>)}</tbody></table>{!assets.length&&<p className="empty">No assets. Add systems you own or are authorized to assess.</p>}</div></section>}
 {tab==="Case files"&&<section className="panel fullpanel"><div className="panelhead"><div><span className="eyebrow">INVESTIGATION REGISTRY</span><h2>Case files</h2></div><Badge>{cases.length} CASES</Badge></div><div className="searchbar"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search case files…"/></div><CaseRows rows={caseRows} onStatus={status} detail/></section>}
 {tab==="Sources"&&<section className="panel fullpanel"><div className="panelhead"><div><span className="eyebrow">SOURCE REGISTER</span><h2>Information provenance</h2></div><Badge>{sources.length} SOURCES</Badge></div><div className="sourcegrid">{sources.map(s=><article className="sourcecard" key={s.id}><div className="sourcehead"><Database size={16}/><Badge>{s.reliability}</Badge></div><h3>{s.name}</h3><small>{s.kind}</small><a href={s.url} target="_blank" rel="noreferrer">{s.url} <ExternalLink size={11}/></a><p>{s.notes||"No analyst notes."}</p></article>)}{!sources.length&&<p className="empty">Register public and reputable sources, then assess their reliability.</p>}</div></section>}
 </>}
 </section></main>
 {modal&&<div className="modalback" onClick={()=>setModal("")}><form className="modal" onClick={e=>e.stopPropagation()} onSubmit={e=>{
 if(modal==="case")save(e,"/cases",caseF,()=>setCaseF({title:"",category:"GENERAL",summary:""}));
 if(modal==="source")save(e,"/sources",sourceF,()=>setSourceF({name:"",kind:"OTHER",url:"",reliability:"UNASSESSED",notes:""}));
 if(modal==="asset")save(e,"/assets",assetF,()=>setAssetF({label:"",asset_type:"DOMAIN",identifier:"",scope:"OWNED",notes:""}));
 if(modal==="observation")save(e,"/observations",{...obsF,case_id:obsF.case_id||null,source_id:obsF.source_id||null,latitude:obsF.latitude===""?null:Number(obsF.latitude),longitude:obsF.longitude===""?null:Number(obsF.longitude)},()=>setObsF({case_id:"",source_id:"",kind:"GEOINT",title:"",details:"",latitude:"",longitude:"",confidence:"UNASSESSED"}))
 }}><div className="modalhead"><div><span className="eyebrow">MRECON WORKSPACE</span><h2>{modal==="case"?"Create case file":modal==="source"?"Register intelligence source":modal==="asset"?"Catalogue authorized asset":"Record intelligence observation"}</h2></div><button type="button" className="textbtn" onClick={()=>setModal("")}>CLOSE ×</button></div>
 {modal==="case"&&<><Field label="CASE TITLE"><input required minLength="3" value={caseF.title} onChange={e=>setCaseF({...caseF,title:e.target.value})}/></Field><Field label="DISCIPLINE"><select value={caseF.category} onChange={e=>setCaseF({...caseF,category:e.target.value})}>{["GENERAL","GEOINT","OSINT","ASSET","THREAT"].map(x=><option key={x}>{x}</option>)}</select></Field><Field label="RESEARCH NOTES"><textarea rows="4" value={caseF.summary} onChange={e=>setCaseF({...caseF,summary:e.target.value})}/></Field></>}
 {modal==="source"&&<><Field label="SOURCE NAME"><input required value={sourceF.name} onChange={e=>setSourceF({...sourceF,name:e.target.value})}/></Field><Field label="SOURCE URL"><input required type="url" placeholder="https://" value={sourceF.url} onChange={e=>setSourceF({...sourceF,url:e.target.value})}/></Field><div className="formrow"><Field label="TYPE"><select value={sourceF.kind} onChange={e=>setSourceF({...sourceF,kind:e.target.value})}>{["NEWS","GOVERNMENT","RESEARCH","SOCIAL","TECHNICAL","OTHER"].map(x=><option key={x}>{x}</option>)}</select></Field><Field label="RELIABILITY"><select value={sourceF.reliability} onChange={e=>setSourceF({...sourceF,reliability:e.target.value})}>{["UNASSESSED","HIGH","MEDIUM","LOW"].map(x=><option key={x}>{x}</option>)}</select></Field></div><Field label="ANALYST NOTES"><textarea rows="3" value={sourceF.notes} onChange={e=>setSourceF({...sourceF,notes:e.target.value})}/></Field></>}
 {modal==="observation"&&<><Field label="OBSERVATION TITLE"><input required minLength="3" value={obsF.title} onChange={e=>setObsF({...obsF,title:e.target.value})}/></Field><Field label="CLASSIFICATION"><select value={obsF.kind} onChange={e=>setObsF({...obsF,kind:e.target.value})}>{["GEOINT","OSINT","THREAT","NOTE"].map(x=><option key={x}>{x}</option>)}</select></Field><div className="formrow"><Field label="LATITUDE"><input type="number" min="-90" max="90" step="any" placeholder="Optional" value={obsF.latitude} onChange={e=>setObsF({...obsF,latitude:e.target.value})}/></Field><Field label="LONGITUDE"><input type="number" min="-180" max="180" step="any" placeholder="Optional" value={obsF.longitude} onChange={e=>setObsF({...obsF,longitude:e.target.value})}/></Field></div><div className="formrow"><Field label="LINK CASE"><select value={obsF.case_id} onChange={e=>setObsF({...obsF,case_id:e.target.value})}><option value="">None</option>{cases.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></Field><Field label="SOURCE"><select value={obsF.source_id} onChange={e=>setObsF({...obsF,source_id:e.target.value})}><option value="">Unattributed</option>{sources.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></Field></div><Field label="CONFIDENCE"><select value={obsF.confidence} onChange={e=>setObsF({...obsF,confidence:e.target.value})}>{["UNASSESSED","HIGH","MEDIUM","LOW"].map(x=><option key={x}>{x}</option>)}</select></Field><Field label="DETAILS / CITATION"><textarea rows="4" value={obsF.details} onChange={e=>setObsF({...obsF,details:e.target.value})}/></Field></>}
 {modal==="asset"&&<><Field label="ASSET LABEL"><input required value={assetF.label} onChange={e=>setAssetF({...assetF,label:e.target.value})}/></Field><div className="formrow"><Field label="TYPE"><select value={assetF.asset_type} onChange={e=>setAssetF({...assetF,asset_type:e.target.value})}>{["DOMAIN","IP","URL","SERVICE","OTHER"].map(x=><option key={x}>{x}</option>)}</select></Field><Field label="SCOPE"><select value={assetF.scope} onChange={e=>setAssetF({...assetF,scope:e.target.value})}>{["OWNED","AUTHORIZED","REFERENCE"].map(x=><option key={x}>{x}</option>)}</select></Field></div><Field label="IDENTIFIER"><input required value={assetF.identifier} onChange={e=>setAssetF({...assetF,identifier:e.target.value})}/></Field><Field label="NOTES"><textarea rows="3" value={assetF.notes} onChange={e=>setAssetF({...assetF,notes:e.target.value})}/></Field></>}
 <button className="primary submitbtn">SAVE RECORD</button></form></div>}
 </div>
}
function ObservationRows({rows}){return <div className="obslist">{rows.map(o=><article key={o.id}><Badge>{o.kind} · {o.confidence}</Badge><h3>{o.title}</h3><p>{o.details||"No details recorded."}</p><small>SOURCE: {o.source_name||"UNATTRIBUTED"} · {stamp(o.created_at)}</small></article>)}{!rows.length&&<p className="empty">No observations recorded.</p>}</div>}
