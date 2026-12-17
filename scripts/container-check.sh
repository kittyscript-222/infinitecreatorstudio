#!/bin/sh
set -eu
image=${1:-ics:release}
name=ics-check-$$
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
docker run -d --name "$name" --read-only --cap-drop ALL --security-opt no-new-privileges \
  --tmpfs /tmp:rw,nosuid,nodev,size=64m --network none \
  -e APP_URL=https://studio.example.test -e ADMIN_HOST=admin.example.test "$image" >/dev/null
for attempt in 1 2 3 4 5 6 7 8 9 10; do
  if docker exec "$name" node scripts/health.mjs; then break; fi
  sleep 1
done
docker exec -i "$name" node --import tsx <<'NODE'
const {request}=require("node:http")
const assert=require("node:assert/strict")
const fs=require("node:fs")
assert.ok(fs.existsSync(".next/server/instrumentation.js"),"Missing request diagnostics")
const get=path=>new Promise((resolve,reject)=>{
 const req=request({host:"127.0.0.1",port:3000,path,headers:{host:"studio.example.test"}},r=>{
 r.resume()
 resolve(r)
 })
 req.on("error",reject)
 req.end()
})
async function check(){
 assert.notEqual(process.getuid(),0)
 for(const file of [".env",".local",".git","scripts/stress.ts","scripts/seed.ts","scripts/local.mjs","/run/secrets/ca_bundle"])assert.equal(fs.existsSync(file),false)
 assert.equal((await get("/api/health/live")).statusCode,204)
 assert.equal((await get("/api/health/ready")).statusCode,503)
 const page=await get("/login")
 assert.equal(page.statusCode,200)
 assert.match(page.headers["content-security-policy"],/nonce-/)
 assert.match(page.headers["cache-control"],/no-store/)
 assert.equal(await require("./lib/scanner.ts").cleanUpload(Buffer.from("test")),false)
}
check().catch(error=>{console.error(error);process.exitCode=1})
NODE

# Check both packaged entry points in the network-isolated, unprivileged image.
docker exec -i "$name" node <<'NODE'
const {createServer}=require("node:net")
const {once}=require("node:events")
const {spawn}=require("node:child_process")
const {randomBytes}=require("node:crypto")
const assert=require("node:assert/strict")
const env={...process.env,SCANNER_SECRET:randomBytes(32).toString("hex"),STORED_UPLOADS:"socket",CLAMD_SOCKET:"/tmp/mock-clamd.sock"}
const start=script=>spawn(process.execPath,["--import","tsx","scripts/scan-"+script+".ts"],{env,stdio:"inherit"})
async function check(){
 let pinged=false
 const daemon=createServer(socket=>socket.once("data",chunk=>{
   pinged=chunk.toString()==="zPING\0"
   socket.end(pinged?"PONG\0":"ERROR\0")
 }))
 daemon.listen(env.CLAMD_SOCKET)
 await once(daemon,"listening")
 const bridge=start("server")
 try{
   for(let i=0;i<8 && bridge.exitCode===null;i++){
     const [status]=await once(start("health"),"exit")
     if(status===0 && pinged)return
     await new Promise(resolve=>setTimeout(resolve,250))
   }
   assert.fail("Packaged scanner health check failed")
 }finally{
   bridge.kill()
   daemon.close()
 }
}
check().catch(error=>{console.error(error);process.exitCode=1})
NODE
