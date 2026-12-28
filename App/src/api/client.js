let csrf='';
export function setCsrf(value){csrf=value||''}
export async function request(path,{method='GET',body,signal}={}){
 const headers={};if(csrf)headers['X-CSRF-Token']=csrf;
 if(body&&!(body instanceof FormData))headers['Content-Type']='application/json';
 const response=await fetch('/api'+path,{method,credentials:'same-origin',headers,body:body instanceof FormData?body:body?JSON.stringify(body):undefined,signal});
 const result=response.status===204?null:await response.json().catch(()=>null);
 if(!response.ok)throw Object.assign(new Error(result?.error?.message||'Sunucuya ulaşılamadı. Lütfen yeniden deneyin.'),{status:response.status,code:result?.error?.code});
 return result;
}
