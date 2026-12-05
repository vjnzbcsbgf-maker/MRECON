import {useEffect,useMemo,useRef,useState} from "react";
import maplibregl from "maplibre-gl";
import exifr from "exifr";
import {Globe2,Satellite,Mountain,ImagePlus,ShieldCheck,MapPin,FileSearch,AlertTriangle,Info,Layers3,RefreshCw,Fingerprint} from "lucide-react";

const imagery="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const osm="https://tile.openstreetmap.org/{z}/{x}/{y}.png";
let wasmPromise;
async function visualFingerprint(file){
  if(!wasmPromise){
    wasmPromise=(async()=>{
      const response=await fetch("/mrecon_geoint.wasm",{cache:"force-cache"});
      if(!response.ok)throw new Error("WASM module not present");
      const bytes=await response.arrayBuffer();
      return (await WebAssembly.instantiate(bytes,{})).instance;
    })();
  }
  const instance=await wasmPromise;
  const bitmap=await createImageBitmap(file);
  const canvas=document.createElement("canvas");canvas.width=9;canvas.height=8;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  ctx.drawImage(bitmap,0,0,9,8);bitmap.close();
  const pixels=ctx.getImageData(0,0,9,8).data;
  const ptr=1024, memory=new Uint8Array(instance.exports.memory.buffer);
  memory.set(pixels,ptr);
  const value=instance.exports.visual_hash(ptr,pixels.length,9,8);
  return BigInt(value).toString(16).padStart(16,"0");
}
function GlobalMap({records,photoPoint}){
 const node=useRef(null),map=useRef(null),markers=useRef([]);
 const [mode,setMode]=useState("globe"),[ready,setReady]=useState(false),[mapError,setMapError]=useState("");
 useEffect(()=>{
  if(!node.current||map.current)return;
  let m;
  try{
   m=new maplibregl.Map({
    container:node.current,
    style:{version:8,sources:{
      imagery:{type:"raster",tiles:[imagery],tileSize:256,attribution:"Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community"},
      osm:{type:"raster",tiles:[osm],tileSize:256,attribution:"© OpenStreetMap contributors"}
    },layers:[
      {id:"imagery",type:"raster",source:"imagery"},
      {id:"osm-fallback",type:"raster",source:"osm",layout:{visibility:"none"}}
    ]},
    center:[0,15],zoom:1.2,projection:{type:"globe"}
   });
   m.addControl(new maplibregl.NavigationControl({visualizePitch:true}),"top-right");
   m.addControl(new maplibregl.ScaleControl({unit:"metric"}),"bottom-left");
   m.on("load",()=>{
    setReady(true);
    try{m.addSource("terrain-dem",{type:"raster-dem",tiles:["https://demotiles.maplibre.org/terrain-tiles/{z}/{x}/{y}.png"],tileSize:256,encoding:"terrarium"});}
    catch{setMapError("3D elevation layer unavailable; 2D map remains available.");}
    requestAnimationFrame(()=>m.resize());
   });
   m.on("error",e=>{
    const source=e?.sourceId||e?.source?.id||"";
    if(source==="imagery"&&m.getLayer("osm-fallback")){
      m.setLayoutProperty("osm-fallback","visibility","visible");
      setMapError("Satellite provider unavailable; showing OpenStreetMap fallback.");
    }else if(!ready)setMapError("Map provider is loading or unavailable. Check internet and reload.");
   });
   map.current=m;
   const observer=new ResizeObserver(()=>m&&m.resize());
   observer.observe(node.current);
   return ()=>{observer.disconnect();markers.current.forEach(x=>x.remove());m.remove();map.current=null;setReady(false)};
  }catch(e){setMapError("Map initialization failed: "+e.message)}
 },[]);
 useEffect(()=>{
  const m=map.current;if(!m||!ready)return;
  markers.current.forEach(x=>x.remove());markers.current=[];
  const items=[...records.filter(x=>x.latitude!=null&&x.longitude!=null&&Number.isFinite(Number(x.latitude))&&Number.isFinite(Number(x.longitude))&&Math.abs(Number(x.latitude))<=90&&Math.abs(Number(x.longitude))<=180).map(x=>({lng:Number(x.longitude),lat:Number(x.latitude),label:x.title||"Case observation",kind:"record"})),...(photoPoint?[{lng:photoPoint.longitude,lat:photoPoint.latitude,label:"GPS embedded in supplied image — unverified metadata",kind:"photo"}]:[])];
  items.forEach(p=>{
    const el=document.createElement("div");el.className="geo-marker "+(p.kind==="photo"?"photo-marker":"");
    const marker=new maplibregl.Marker({element:el}).setLngLat([p.lng,p.lat]).setPopup(new maplibregl.Popup({offset:18}).setText(p.label)).addTo(m);markers.current.push(marker);
  });
  if(items.length===1)m.flyTo({center:[items[0].lng,items[0].lat],zoom:9,duration:700});
  else if(items.length>1){const b=new maplibregl.LngLatBounds();items.forEach(p=>b.extend([p.lng,p.lat]));m.fitBounds(b,{padding:70,maxZoom:9,duration:700})}
  else m.easeTo({center:[0,15],zoom:1.2,duration:300});
 },[records,photoPoint,ready]);
 function setView(next){
  setMode(next);const m=map.current;if(!m)return;
  if(next==="globe"){m.setTerrain(null);m.setProjection({type:"globe"});m.easeTo({pitch:0,duration:500})}
  if(next==="terrain"){m.setProjection({type:"mercator"});if(m.getSource("terrain-dem"))m.setTerrain({source:"terrain-dem",exaggeration:1.15});m.easeTo({pitch:55,zoom:3,duration:700})}
  if(next==="satellite"){m.setTerrain(null);m.setProjection({type:"mercator"});m.easeTo({pitch:0,duration:500})}
  requestAnimationFrame(()=>m.resize());
 }
 return <div className="geo-map-shell">
  <div className="geo-map-toolbar"><div className="geo-map-label"><Globe2 size={15}/> GLOBAL IMAGERY</div><div className="geo-map-modes"><button className={mode==="globe"?"active":""} onClick={()=>setView("globe")}><Globe2 size={13}/> Globe</button><button className={mode==="terrain"?"active":""} onClick={()=>setView("terrain")}><Mountain size={13}/> 3D terrain</button><button className={mode==="satellite"?"active":""} onClick={()=>setView("satellite")}><Satellite size={13}/> Satellite</button><button onClick={()=>map.current?.resize()} title="Resize map"><RefreshCw size={13}/></button></div></div>
  <div ref={node} className="geo-map-canvas" role="img" aria-label="Interactive global map"/>
  <div className="geo-map-footer"><span>● Case records / supplied-image GPS</span><span>{mapError|| (ready?"Global coverage · Esri imagery":"Initializing map…")}</span></div>
 </div>
}
export default function GeoWorkspace({records=[]}){
 const [file,setFile]=useState(null),[preview,setPreview]=useState(""),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[metadata,setMetadata]=useState(null),[error,setError]=useState(""),[notes,setNotes]=useState("");
 const photoPoint=useMemo(()=>metadata?.gps?.latitude!=null&&metadata?.gps?.longitude!=null?{latitude:metadata.gps.latitude,longitude:metadata.gps.longitude}:null,[metadata]);
 useEffect(()=>{if(!file){setPreview("");return}const u=URL.createObjectURL(file);setPreview(u);return()=>URL.revokeObjectURL(u)},[file]);
 async function inspect(){
  if(!file||!consent)return;setBusy(true);setError("");setMetadata(null);
  try{
   const data=await exifr.parse(file,{gps:true,tiff:true,exif:true,iptc:true,xmp:true,icc:false});
   const gps=data?.latitude!=null&&data?.longitude!=null?{latitude:data.latitude,longitude:data.longitude,altitude:data.GPSAltitude??null,direction:data.GPSImgDirection??null}:null;
   let fingerprint=null;try{fingerprint=await visualFingerprint(file)}catch{fingerprint="WASM module unavailable — metadata inspection still completed";}
   setMetadata({camera:[data?.Make,data?.Model].filter(Boolean).join(" ")||null,date:data?.DateTimeOriginal||data?.CreateDate||data?.ModifyDate||null,software:data?.Software||null,orientation:data?.Orientation||null,gps,dimensions:data?.ImageWidth&&data?.ImageHeight?data.ImageWidth+" × "+data.ImageHeight:null,visualFingerprint:fingerprint,rawFields:Object.keys(data||{}).filter(k=>!["MakerNote","UserComment","ThumbnailImage","Image"].includes(k)).length});
  }catch(e){setError("No se pudieron leer metadatos compatibles. La imagen permanece en este navegador.");}
  finally{setBusy(false)}
 }
 return <div className="geo-workspace">
  <section className="geo-intro"><div><span className="eyebrow">GLOBAL GEOINT / EVIDENCE WORKBENCH</span><h2>Geospatial operations</h2><p>Cartografía mundial, terreno 3D, análisis de metadatos y huellas visuales reproducibles. Las coordenadas EXIF son pistas no verificadas; no equivalen a una inferencia visual de ubicación.</p></div><div className="geo-intro-mark"><Globe2 size={30}/><b>WORLDWIDE</b><small>GLOBAL COVERAGE</small></div></section>
  <GlobalMap records={records} photoPoint={photoPoint}/>
  <div className="geo-columns">
   <section className="panel geo-upload-panel"><div className="panelhead"><div><span className="eyebrow">01 / IMAGE EVIDENCE</span><h2>Inspect supplied photograph</h2></div><span className="tag">LOCAL PROCESSING</span></div>
    <label className="geo-drop"><ImagePlus size={24}/><b>{file?file.name:"Select an image"}</b><small>JPG, TIFF, PNG, WebP · processed in this browser</small><input type="file" accept="image/jpeg,image/tiff,image/png,image/webp" onChange={e=>{setFile(e.target.files?.[0]||null);setMetadata(null);setError("")}}/></label>
    {preview&&<img className="geo-preview" src={preview} alt="Selected image preview"/>}
    <label className="geo-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>I own this image or have explicit permission to inspect its metadata and location information.</span></label>
    <button className="primary" disabled={!file||!consent||busy} onClick={inspect}><FileSearch size={14}/>{busy?"INSPECTING…":"INSPECT METADATA + VISUAL FINGERPRINT"}</button>
    {error&&<p className="geo-error"><AlertTriangle size={14}/>{error}</p>}
    {metadata&&<div className="geo-metadata"><div className="geo-result-title"><ShieldCheck size={15}/> METADATA REPORT</div>
      <div className="geo-data-row"><span>Camera</span><b>{metadata.camera||"Not present"}</b></div>
      <div className="geo-data-row"><span>Date captured</span><b>{metadata.date?new Date(metadata.date).toLocaleString():"Not present"}</b></div>
      <div className="geo-data-row"><span>Software</span><b>{metadata.software||"Not present"}</b></div>
      <div className="geo-data-row"><span>Image size</span><b>{metadata.dimensions||"Not present"}</b></div>
      <div className="geo-data-row"><span>GPS coordinates</span><b>{metadata.gps?metadata.gps.latitude.toFixed(6)+", "+metadata.gps.longitude.toFixed(6):"No GPS metadata"}</b></div>
      {metadata.gps?.altitude!=null&&<div className="geo-data-row"><span>GPS altitude</span><b>{Number(metadata.gps.altitude).toFixed(1)} m</b></div>}
      <div className="geo-data-row"><span>EXIF/XMP fields</span><b>{metadata.rawFields}</b></div>
      <div className="geo-data-row"><span>Rust/WASM visual hash</span><b className="mono">{metadata.visualFingerprint}</b></div>
      {metadata.gps&&<p className="geo-note"><MapPin size={13}/> GPS read directly from the supplied file. It may be absent, altered or inaccurate; verify independently before relying on it.</p>}
      <p className="geo-note"><Fingerprint size={13}/> The Rust/WASM fingerprint is a compact visual similarity aid, not an image-to-location model.</p>
    </div>}
   </section>
   <section className="panel geo-analysis-panel"><div className="panelhead"><div><span className="eyebrow">02 / VISUAL REVIEW</span><h2>Analyst evidence worksheet</h2></div><span className="tag">SOURCE CORRELATION</span></div>
    <div className="geo-guidance"><Info size={15}/><p>Use this worksheet for public landmarks, signage and independently verifiable context. A single image rarely proves an exact location. Record uncertainty and cite sources; do not infer private residences or identify people.</p></div>
    <label className="field"><span>VISIBLE PUBLIC LANDMARKS / SIGNAGE</span><textarea rows="3" maxLength="2000" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Describe public monuments, street signs, named venues or distinctive public features…"/></label>
    <div className="geo-checklist"><div><Layers3 size={15}/><span>Cross-check against at least two independent public sources</span></div><div><ShieldCheck size={15}/><span>Record source URLs and retrieval dates in the case file</span></div><div><AlertTriangle size={15}/><span>Mark visual conclusions as hypotheses, not confirmed facts</span></div></div>
    <div className="geo-disclaimer">No face search, private-person tracking, automated home identification, or covert location inference. The original photo is not uploaded to MRECON or a third-party analysis service.</div>
   </section>
  </div>
 </div>
}
