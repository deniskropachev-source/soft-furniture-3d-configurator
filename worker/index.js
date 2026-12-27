/**
 * Cloudflare Worker: secure lead intake for Soft Furniture AI.
 * Secrets: BITRIX_WEBHOOK_URL (optional until portal is configured).
 * Binding: DB (Cloudflare D1).
 */
const cors = {
  "Access-Control-Allow-Origin": "https://deniskropachev-source.github.io",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Idempotency-Key",
  "Vary": "Origin"
};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
function validLead(x){
  if(!x||typeof x!=="object")return "Ожидается JSON-объект.";
  for(const k of ["configurationId","createdAt","source","product","dimensions","modules","upholstery","configuratorUrl"])if(x[k]===undefined||x[k]===null)return "Отсутствует поле "+k+".";
  if(typeof x.configurationId!=="string"||x.configurationId.length>128)return "Некорректный configurationId.";
  if(!["kompas-obj","catalog","photo"].includes(x.source))return "Недопустимый source.";
  if(!x.product.id||!x.product.name||!x.product.category)return "Неполные сведения о модели.";
  for(const k of ["width","depth","height"])if(!Number.isFinite(x.dimensions[k])||x.dimensions[k]<=0)return "Некорректный размер "+k+".";
  if(x.dimensions.unit!=="mm")return "Размеры должны быть указаны в миллиметрах.";
  try{const u=new URL(x.configuratorUrl);if(u.protocol!=="https:"||u.hostname!=="deniskropachev-source.github.io")return "Недопустимая ссылка конфигуратора.";}catch{return "Некорректная ссылка конфигуратора.";}
  if(x.customer&&x.customer.consent!==true&&(x.customer.name||x.customer.phone||x.customer.email))return "Для передачи контактных данных требуется согласие.";
  if(x.customer?.email&&(!String(x.customer.email).includes("@")||String(x.customer.email).length>254))return "Некорректный email.";
  if(x.customer?.phone&&String(x.customer.phone).length>40)return "Некорректный телефон.";
  if(JSON.stringify(x).length>65536)return "Заявка превышает допустимый размер.";
  return null;
}
async function pushBitrix(env,lead){
  if(!env.BITRIX_WEBHOOK_URL)return {status:"pending-portal-setup"};
  const base=env.BITRIX_WEBHOOK_URL.replace(/\/$/,"")+"/crm.deal.add.json";
  let contactId=null;
  if(lead.customer&&(lead.customer.name||lead.customer.phone||lead.customer.email)){
    const contactFields={NAME:lead.customer.name||"Клиент сайта"};
    if(lead.customer.phone)contactFields.PHONE=[{VALUE:lead.customer.phone,VALUE_TYPE:"WORK"}];
    if(lead.customer.email)contactFields.EMAIL=[{VALUE:lead.customer.email,VALUE_TYPE:"WORK"}];
    const contactResponse=await fetch(env.BITRIX_WEBHOOK_URL.replace(/\/$/,"")+"/crm.contact.add.json",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({fields:contactFields})});
    const contactResult=await contactResponse.json();
    if(!contactResponse.ok||contactResult.error)throw new Error(contactResult.error_description||contactResult.error||"Bitrix24 contact creation failed");
    contactId=contactResult.result;
  }
  const fields={
    TITLE:"Заявка с конфигуратора: "+lead.product.name+" ["+lead.configurationId+"]",
    COMMENTS:[
      "Configuration ID: "+lead.configurationId,
      "Модель: "+lead.product.name+" ("+lead.product.id+")",
      "Габариты, мм: "+lead.dimensions.width+" × "+lead.dimensions.depth+" × "+lead.dimensions.height,
      "Модули: "+JSON.stringify(lead.modules),
      "Обивка: "+JSON.stringify(lead.upholstery),
      "Конфигурация: "+lead.configuratorUrl
    ].join("\\n")
  };
  if(contactId)fields.CONTACT_ID=contactId;
  const response=await fetch(base,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({fields})});
  const result=await response.json();
  if(!response.ok||result.error)throw new Error(result.error_description||result.error||"Bitrix24 request failed");
  return {status:"created",dealId:result.result,contactId};
}
export default {
 async fetch(request,env){
  const origin=request.headers.get("Origin");
  if(origin&&origin!=="https://deniskropachev-source.github.io")return json({error:"origin_not_allowed"},403);
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  const url=new URL(request.url);
  if(request.method==="GET"&&url.pathname==="/health")return json({status:"ok",service:"soft-furniture-lead-api"});
  if(url.pathname!=="/api/v1/configuration-leads")return json({error:"not_found"},404);
  if(request.method!=="POST")return json({error:"method_not_allowed"},405);
  if(!env.DB)return json({error:"database_not_configured"},503);
  const length=Number(request.headers.get("Content-Length")||0);
  if(length>65536)return json({error:"payload_too_large"},413);
  let lead;try{lead=await request.json();}catch{return json({error:"invalid_json"},400);}
  const problem=validLead(lead);if(problem)return json({error:"validation_failed",message:problem},400);
  const key=request.headers.get("Idempotency-Key")||lead.configurationId;
  if(key.length>160)return json({error:"invalid_idempotency_key"},400);
  const existing=await env.DB.prepare("SELECT response_json FROM leads WHERE idempotency_key=?").bind(key).first();
  if(existing)return json(JSON.parse(existing.response_json),200);
  let crm={status:"pending-portal-setup"};
  try{crm=await pushBitrix(env,lead);}catch(error){crm={status:"error",message:String(error.message||error).slice(0,300)};}
  const result={accepted:true,configurationId:lead.configurationId,crm};
  try{
    await env.DB.prepare("INSERT INTO leads (idempotency_key,configuration_id,payload_json,response_json,created_at) VALUES (?,?,?,?,?)").bind(key,lead.configurationId,JSON.stringify(lead),JSON.stringify(result),new Date().toISOString()).run();
  }catch(error){
    const raced=await env.DB.prepare("SELECT response_json FROM leads WHERE idempotency_key=?").bind(key).first();
    if(raced)return json(JSON.parse(raced.response_json),200);
    throw error;
  }
  return json(result,202);
 }
};
