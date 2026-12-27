/**
 * OBJ import pipeline for KOMPAS-3D exports.
 * OBJ units must be specified by the operator; dimensions are normalized to mm.
 * MTL textures are not embedded in OBJ and must be supplied separately.
 */
export function parseKompasOBJ(source,{knownWidthMm=null,unitScaleToMm=1,maxVertices=250000,maxFaces=250000}={}) {
 if(typeof source!=="string"||!source.trim())throw new Error("empty-obj");
 const vertices=[],groups=new Map();let objectName="Model",materialName="Default";
 const groupKey=()=>objectName+"::"+materialName;
 const ensure=()=>{const key=groupKey();if(!groups.has(key))groups.set(key,{name:objectName+"_"+materialName,v:[],faces:[],color:"#777777"});return groups.get(key);};
 for(const raw of source.split(/\r?\n/)){
  const line=raw.trim();if(!line||line.startsWith("#"))continue;
  const p=line.split(/\s+/),op=p[0];
  if(op==="o"||op==="g"){objectName=p.slice(1).join("_").replace(/[^\w-]/g,"_")||"Model";continue;}
  if(op==="usemtl"){materialName=p.slice(1).join("_").replace(/[^\w-]/g,"_")||"Default";continue;}
  if(op==="v"&&p.length>=4){const v=p.slice(1,4).map(Number);if(v.every(Number.isFinite))vertices.push(v);if(vertices.length>maxVertices)throw new Error("too-large");continue;}
  if(op==="f"&&p.length>=4){
   const face=p.slice(1).map(token=>{const n=Number(token.split("/")[0]);return n<0?vertices.length+n:n-1;});
   if(face.length<3||face.some(i=>!Number.isInteger(i)||i<0||i>=vertices.length))throw new Error("invalid-face");
   const g=ensure();for(let i=1;i<face.length-1;i++)g.faces.push([face[0],face[i],face[i+1]]);
   let total=0;for(const x of groups.values())total+=x.faces.length;if(total>maxFaces)throw new Error("too-large");
  }
 }
 if(vertices.length<4||![...groups.values()].some(g=>g.faces.length))throw new Error("invalid-obj");
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const v of vertices)for(let a=0;a<3;a++){min[a]=Math.min(min[a],v[a]);max[a]=Math.max(max[a],v[a]);}
 const span=max.map((v,i)=>v-min[i]);if(span.some(v=>!Number.isFinite(v)||v<=1e-8))throw new Error("flat-obj");
 const scale=knownWidthMm?knownWidthMm/(span[0]*unitScaleToMm):unitScaleToMm;
 const cx=(min[0]+max[0])/2,cy=(min[1]+max[1])/2,cz=(min[2]+max[2])/2;
 const meshes=[...groups.values()].map(g=>({...g,v:vertices.map(([x,y,z])=>[(x-cx)*scale,(y-cy)*scale,(z-min[2])*scale])}));
 return {meshes,dimensions:{width:Math.round(span[0]*scale),depth:Math.round(span[1]*scale),height:Math.round(span[2]*scale)},sourceBounds:{min,max},units:"mm",scaleToMm:scale,materialGroups:groups.size};
}
export function validateOBJAssetDescriptor(asset){
 const errors=[];if(!asset||typeof asset!=="object")return {valid:false,errors:["Asset descriptor is missing."]};
 for(const k of ["id","name","obj"])if(typeof asset[k]!=="string"||!asset[k].trim())errors.push("Missing "+k);
 if(asset.obj&&!/^https:\/\//.test(asset.obj)&&!asset.obj.startsWith("/"))errors.push("OBJ path must be a site-relative path or HTTPS URL.");
 if(asset.mtl&&typeof asset.mtl!=="string")errors.push("MTL path must be a string.");
 for(const group of ["back","armrests","seats"]){
  if(asset.modules&&asset.modules[group]!==undefined&&!Array.isArray(asset.modules[group]))errors.push("modules."+group+" must be an array.");
  for(const module of asset.modules?.[group]||[]){
   if(!module.id||!module.name||!module.obj)errors.push("Every published module requires id, name and obj.");
   if(!module.positionMm||!["x","y","z"].every(axis=>Number.isFinite(module.positionMm[axis])))errors.push("Module "+(module.id||"unknown")+" requires positionMm X/Y/Z in millimeters.");
   if(module.rotationDeg&&!["x","y","z"].every(axis=>Number.isFinite(module.rotationDeg[axis]??0)))errors.push("Module "+module.id+" has invalid rotationDeg.");
  }
 }
 return {valid:errors.length===0,errors};
}
