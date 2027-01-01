import type { Pen } from "./reel-art";
import { hookTypeface, type StarletFrame } from "./starlet";
import { prepareTypeface, selection } from "./typefaces";

// Keep the review numbers distinct from the legacy Contact Sheet and Soft focus.
export const openings={"02 · Sunday Edit":"Small caps above a Bodoni headline and two rising photos.","04 · Contact Sheet":"An italic lead over bold capitals and three sliding photos.","06 · Soft Focus":"Soft serif type with four photos in two side columns.","08 · Second Light":"An italic opening above a stepped trio of photos.","10 · In Print":"Three staggered lines over two offset photos.","11 · Blue Hour":"A clean Outfit headline and four photos in a low strip.","15 · Last Light":"A soft italic opening and three photos that reveal from the center."} as const;
export type Opening=keyof typeof openings;
export function isOpening(name:string):name is Opening{return Object.hasOwn(openings,name)}
type Row=[string,number,"c"|"l"|"r",(1|2)?];
const styles:Record<Opening,{cuts:number[]; rows:Row[];motion:number}>={"02 · Sunday Edit":{"cuts":[3],"rows":[["Instrument Sans 600",5,"c",1],["Bodoni Moda 500",20,"c"]],"motion":1},"04 · Contact Sheet":{"cuts":[3],"rows":[["Newsreader 500 italic",11,"l"],["Archivo 600",19,"l",2]],"motion":3},"06 · Soft Focus":{"cuts":[3],"rows":[["Bodoni Moda 500",12,"c"],["Instrument Serif 400 italic",19,"c"]],"motion":5},"08 · Second Light":{"cuts":[2],"rows":[["Cormorant Garamond 600 italic",15,"c"],["Instrument Sans 600",12,"c"]],"motion":7},"10 · In Print":{"cuts":[2,3],"rows":[["Instrument Serif 400 italic",9,"l"],["Bodoni Moda 500",18,"c",2],["Figtree 600",5,"r",1]],"motion":9},"11 · Blue Hour":{"cuts":[3],"rows":[["Outfit 600",10,"c"],["Outfit 600",16,"c",2]],"motion":10},"15 · Last Light":{"cuts":[3],"rows":[["Instrument Serif 400 italic",12,"c"],["Manrope 700",14,"c"]],"motion":14}};
const extra:Record<string,string>={"Instrument Sans 600":"instrument-sans-latin-600-normal","Bodoni Moda 500":"bodoni-moda-latin-500-normal","Archivo 600":"archivo-latin-600-normal","Cormorant Garamond 600 italic":"cormorant-garamond-latin-600-italic","Manrope 700":"manrope-latin-700-normal"};
const loading=new Map<string,Promise<void>>();
async function load(face:string){
 if(!extra[face])return prepareTypeface(face);
 const set=typeof document==="undefined"?(globalThis as unknown as {fonts:FontFaceSet}).fonts:document.fonts;
 const resource=new FontFace("Opening "+face,"url(/openings/"+extra[face]+".woff2)");
 set.add(await resource.load());
}
export async function prepareOpening(name:Opening){
 await Promise.all(styles[name].rows.map(([face])=>{
 if(!loading.has(face))loading.set(face,load(face).catch(err=>{loading.delete(face);throw err}));
 return loading.get(face)
 }))
}
// CSS cubic-bezier(.17,.77,.2,1), sampled by media time for repeatable exports.
function ease(t:number){
 if(t<=0||t>=1)return Math.max(0,Math.min(1,t));
 const curve=(x:number,a:number,b:number)=>3*x*(1-x)*((1-x)*a+x*b)+x*x*x;
 let l=0,r=1;
 for(let i=0;i<12;i++){const x=(l+r)/2;if(curve(x,.17,.2)<t)l=x;else r=x}
 return curve((l+r)/2,.77,1)
}
export function openingPhoto(c:Pen,name:Opening,i:number,t:number,span:number,x:number,y:number,w:number,h:number,img:HTMLCanvasElement|OffscreenCanvas|ImageBitmap){
 const m=styles[name].motion,kind=m%5;
 const p=ease((t/Math.min(1,span/2.2)-.53-i*(m%2?.155:.215))/(kind?.475:.275));
 if(!p)return;
 c.save();c.globalAlpha*=p*Math.min(1,(span-t)/.22);
 if(kind===0){const scale=.89+.11*p;c.translate(x+w/2,y+h/2);c.scale(scale,scale);c.translate(-x-w/2,-y-h/2)}
 if(kind===2)y+=.15*h*(1-p);
 if(kind===3)x+=(x<432?-1:1)*.16*w*(1-p);
 if(kind===1||kind===4){c.beginPath();if(kind===1)c.rect(x,y+h*(1-p),w,h*p);else c.rect(x+w*(1-p)/2,y,w*p,h);c.clip()}
 const k=Math.max(w/img.width,h/img.height);
 c.drawImage(img,(img.width-w/k)/2,(img.height-h/k)/2,w/k,h/k,x,y,w,h);
 c.restore()
}
export function drawOpening(c:Pen,w:number,h:number,name:Opening,colors:readonly string[],text:string,time:number,frame:StarletFrame={}){
 const {rows,cuts,motion:m}=styles[name],span=frame.span??3;
 if(!text.trim()||time>=span||span<=0)return;
 const words=text.trim().split(/\s+/),n=words.length;
 const custom=frame.fontOverride,trio=custom&&selection(custom).length===3;
 const startRow=Math.max(0,rows.length-n);
 let start=0;
 c.save();const lines=rows.slice(startRow).map(([face,size,align,caps],i)=>{
 const j=i+startRow;
 const end=j===rows.length-1?n:Math.max(start+1,Math.min(n-rows.length+j+1,Math.round(cuts[j]*n/5)));
 const raw=words.slice(start,end).join(" ");start=end;
 const label=caps?raw.toUpperCase():raw;
 const role=trio?(n===1?(time<.55?2:time<.86?1:0):rows.length-startRow===2?(i===0?(time<.62?2:0):1):i===0?2:i===1?0:1):0;
 const set=(px:number)=>{
 c.font=custom?hookTypeface(custom,px,role):extra[face]?px+'px "Opening '+face+'"':hookTypeface(face,px);
 c.letterSpacing=px*(caps===1?.19:face.endsWith("italic")?-.025:-.045)+"px";
 };
 let px=size*10.8;set(px);const width=c.measureText(label).width;
 if(width>922)px*=922/width;
 return {j,face,label,align,px,set};
 });
 c.scale(w/1080,h/1920);
 c.textBaseline="middle";c.shadowColor="#1c120c55";c.shadowBlur=w*.01;
 let y=1920*.18-lines.reduce((sum,line)=>sum+line.px*1.05,0)/2;
 lines.forEach(({j,face,label,align,px,set},i)=>{
 const height=px*1.05,center=y+height/2;y+=height;
 const layer=i<Math.ceil(lines.length/2)?"top":"bottom";
 if(frame.layer&&frame.layer!==layer)return;
 const p=ease((time/Math.min(1,span/2.2)-j*.18)/.52);if(!p)return;
 c.save();set(px);c.globalAlpha*=p*Math.min(1,(span-time)/.18);
 c.fillStyle=face.endsWith("italic")?colors[2]:colors[0];
 c.textAlign=align==="l"?"left":align==="r"?"right":"center";
 const x=align==="l"?76:align==="r"?1004:540;
 const q=1-p;
 if(m===3||m===7)c.translate(0,height*q*(m===3?.75:-.25));
 if(m===10||m===14){const scale=1+q*(m===10?.12:-.03);c.translate(540,center);c.scale(scale,scale);c.translate(-540,-center)}
 if((m===5||m===14)&&q>0)c.filter="blur("+q*w*(m===5?.02:.009)+"px)";
 if((m===1||m===3||m===9)&&p<1){c.beginPath();c.rect(0,center-height*(m===9?p:1)*.7,1080,1.4*height*p);c.clip()}
 c.fillText(label,x,center,928);c.restore()
 });
 c.restore();
}
