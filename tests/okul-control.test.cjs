// Gerçek HTTPS/WSS S + iki gerçek helper köprüsü + Yaren'in sender oturum kodu.
// UDP eş listesi ve RTCPeerConnection simüledir; dosya aktarımı kanıtı değildir.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {EventEmitter,once}=require('node:events');
const {WebSocket}=require('../helper/node_modules/ws');
const {HelperServer}=require('../helper/src/bridge-server');
const {SignalClient}=require('../helper/src/signal-client');
const root=path.resolve(__dirname,'..');
const frame=(deviceId,type,transferId=null,payload={})=>({v:1,type,messageId:crypto.randomUUID(),deviceId,transferId,payload});
function collector(ws){
 const queue=[],waiters=[];
 ws.on('message',raw=>{const message=JSON.parse(raw);if(waiters.length)waiters.shift()(message);else queue.push(message)});
 return ()=>queue.length?Promise.resolve(queue.shift()):new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Kontrol mesajı zaman aşımı')),4000);
  waiters.push(message=>{clearTimeout(timer);resolve(message)});
 });
}
test('Ortak okul sürümü: sender teklifi ve onay/SDP gerçek helper ve S yolundan geçer',{timeout:15000},async t=>{
 const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'localdrop-okul-'));
 t.after(()=>fs.rm(temporary,{recursive:true,force:true}));
 const {setupLocal}=await import('../signaling/scripts/setup-local.js');
 const {createSignalingServer}=await import('../signaling/src/server.js');
 const certdir=path.join(temporary,'certs');
 const config=await setupLocal({directory:certdir});
 const ca=await fs.readFile(path.join(certdir,'rootCA.pem'));
 const server=createSignalingServer({...config,port:0,tls:{key:await fs.readFile(path.join(certdir,'server.key')),cert:await fs.readFile(path.join(certdir,'server.pem'))}});
 const address=await server.start();t.after(()=>server.stop());
 const bridges=[];
 for(const device of config.devices.slice(0,2)){
  const signal=new SignalClient({url:`wss://127.0.0.1:${address.port}/signal`,ca,...device});
  signal.on('error',()=>{});
  const discovery=new EventEmitter();discovery.getPeers=()=>config.devices.slice(0,2).filter(p=>p.deviceId!==device.deviceId).map(p=>({deviceId:p.deviceId,displayName:p.displayName,ip:'127.0.0.1',lastSeenMs:Date.now()}));
  const bridge=new HelperServer({port:0,ownDeviceId:device.deviceId,signal,discovery});
  const port=await bridge.start();
  t.after(async()=>{signal.stop();await bridge.stop()});
  const registered=once(signal,'registered');signal.start();await registered;
  bridges.push({port,origin:`http://127.0.0.1:${port}`,device});
 }
 const [A,B]=bridges;
 assert.equal(server.snapshot().sessions,2);
 for(const resource of ['/ui/','/shared/protocol.js','/shared/chunk.js','/shared/hash.js','/sender/helper-client.js','/sender/transfer.js','/sender/session.js','/sender/session-test.html']){
  assert.equal((await fetch(A.origin+resource)).status,200,resource);
 }
 for(const resource of ['/signaling/local/rootCA.key','/helper/config.local.json','/.git/config','/sender/node_modules/ws/package.json']){
  assert.notEqual((await fetch(A.origin+resource)).status,200,resource);
 }
 const {tabToken}=await(await fetch(B.origin+'/tab-token')).json();
 const peer=new WebSocket(`ws://127.0.0.1:${B.port}/bridge`,{origin:B.origin});
 peer.on('error',()=>{});t.after(()=>peer.terminate());
 const next=collector(peer);await once(peer,'open');
 peer.send(JSON.stringify(frame(null,'LOCAL_HELLO',null,{tabToken})));
 assert.equal((await next()).type,'LOCAL_READY');assert.equal((await next()).type,'PEER_LIST');
 // Yaren'in gerçek helper istemcisi kullanılır; yalnız tarayıcı ortamı uyarlanır.
 class BrowserSocket extends WebSocket{constructor(url){super(url,{origin:A.origin})}}
 class MockRTC{
  constructor(){this.localDescription=null;this.remoteDescription=null}
  createDataChannel(){return {readyState:'connecting',bufferedAmount:0,close(){this.readyState='closed'}}}
  async createOffer(){return {type:'offer',sdp:'v=0\r\ns=control-test\r\n'}}
  async setLocalDescription(description){this.localDescription=description}
  async setRemoteDescription(description){this.remoteDescription=description}
  async addIceCandidate(){}
  close(){}
 }
 const context={crypto,performance,setTimeout,clearTimeout,AbortController,TextEncoder,TextDecoder,File,WebSocket:BrowserSocket,RTCPeerConnection:MockRTC,location:{host:`127.0.0.1:${A.port}`},fetch:(url,options)=>fetch(new URL(url,A.origin),options)};
 context.window=context;vm.createContext(context);
 for(const file of ['shared/protocol.js','shared/chunk.js','shared/hash.js','sender/transfer.js','sender/helper-client.js','sender/session.js']){
  vm.runInContext(await fs.readFile(path.join(root,file),'utf8'),context,{filename:file});
 }
 const helper=new context.HelperClient();t.after(()=>helper.disconnect());
 const ready=new Promise(resolve=>{helper.onReady=resolve});await helper.connect();await ready;
 const events=[];const sender=new context.LocalDropSender(helper,event=>events.push(event));t.after(()=>sender.cancel());
 const id=await sender.offer(new File(['school control test'],'control.txt'),B.device.deviceId);
 const offer=await next();assert.equal(offer.type,'FILE_OFFER');assert.equal(offer.transferId,id);
 peer.send(JSON.stringify(frame(B.device.deviceId,'ACCEPT',id)));
 const sdp=await next();assert.equal(sdp.type,'SDP_OFFER');assert.equal(sdp.payload.toDeviceId,B.device.deviceId);
 peer.send(JSON.stringify(frame(B.device.deviceId,'SDP_ANSWER',id,{toDeviceId:A.device.deviceId,sdp:'v=0\r\ns=test-answer\r\n'})));
 // Aynı socket'te gelen sonraki ICE, SDP yanıtının işlenmesi için bariyer olur.
 peer.send(JSON.stringify(frame(B.device.deviceId,'ICE',id,{toDeviceId:A.device.deviceId,candidate:null})));
 await new Promise((resolve,reject)=>{
  const deadline=Date.now()+3000;
  const check=()=>events.some(e=>e.state==='SDP_ANSWER_RECEIVED')?resolve():Date.now()>deadline?reject(Error('SDP yanıtı işlenmedi')):setTimeout(check,10);check();
 });
 sender.cancel();assert.equal((await next()).type,'CANCEL');assert.equal(server.snapshot().transfers,0);
});
