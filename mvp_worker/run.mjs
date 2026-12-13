// One local invocation per authenticated FastAPI request. No second public listener.
import {service} from './features.mjs';
const [route, mime]=process.argv.slice(2);
const chunks=[];
for await(const part of process.stdin)chunks.push(part);
const req=new Request('http://127.0.0.1/api/'+route,{
  method:route==='capabilities'?'GET':'POST',
  headers:{'X-Credora-Chat':'1','Content-Type':mime},
  body:route==='capabilities'?undefined:Buffer.concat(chunks)
});
const response=await service(req,process.env);
process.stdout.write(response.status+'\n'+await response.text());
