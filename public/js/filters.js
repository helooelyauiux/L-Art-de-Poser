// Film looks carried over from the original booth.

export const FILMS=[['classic','Classic'],['noir','Noir'],['warm','Warm mono'],['sepia','Sepia'],['polaroid','Faded Polaroid'],
  ['kodachrome','Kodachrome'],['portra','Portra'],['disposable','Disposable'],['cinematic','Cinematic'],['dreamy','Dreamy'],['original','Original']];
export const GRAIN_MULT={noir:2.2,polaroid:1.6,disposable:1.3,kodachrome:0.7,cinematic:0.6,portra:0.5,dreamy:0.4};
const lumAt=(d,i)=>0.299*d[i]+0.587*d[i+1]+0.114*d[i+2];
const each=(d,fn)=>{for(let i=0;i<d.length;i+=4) fn(i);};
const gray=d=>each(d,i=>{const v=lumAt(d,i); d[i]=d[i+1]=d[i+2]=v;});
const curve=(c,k)=>(c-128)*k+128;

// Pixel-level grades: work in every browser, including Safari (no canvas filter needed).
export const GRADES={
  classic:d=>gray(d),
  noir:d=>{gray(d); each(d,i=>{for(let k=0;k<3;k++){let v=(d[i+k]-128)*1.7+128; if(v>160) v+=(v-160)*0.3; d[i+k]=v;}});},
  warm:d=>{gray(d); each(d,i=>{const v=d[i]; d[i]=v*1.06+6; d[i+1]=v*0.97+2; d[i+2]=v*0.86;});},
  sepia:d=>each(d,i=>{
    const r=d[i],g=d[i+1],b=d[i+2];
    d[i]=.393*r+.769*g+.189*b; d[i+1]=.349*r+.686*g+.168*b; d[i+2]=.272*r+.534*g+.131*b;
    for(let k=0;k<3;k++) d[i+k]=d[i+k]*0.92+10;
  }),
  polaroid:d=>each(d,i=>{
    const sh=Math.max(0,(110-lumAt(d,i))/110);
    for(let k=0;k<3;k++){let v=36+d[i+k]*0.78; if(v>190) v=190+(v-190)*2.2; d[i+k]=v;}
    d[i]+=sh*8; d[i+1]-=sh*4; d[i+2]+=sh*10;
  }),
  kodachrome:d=>each(d,i=>{
    d[i]*=1.12; d[i+2]*=0.94;
    for(let k=0;k<3;k++) d[i+k]=curve(d[i+k],1.18)*0.95+8;
  }),
  portra:d=>each(d,i=>{
    const l=lumAt(d,i);
    const c=[d[i]+8,d[i+1]+3,d[i+2]-4].map(x=>l+(x-l)*0.85).map(x=>x>200?200+(x-200)*0.6:x);
    d[i]=c[0]; d[i+1]=c[1]; d[i+2]=c[2];
  }),
  disposable:d=>{gray(d); each(d,i=>{for(let k=0;k<3;k++) d[i+k]=curve(d[i+k],1.25);});},
  cinematic:d=>each(d,i=>{
    const l=lumAt(d,i);
    for(let k=0;k<3;k++) d[i+k]=l+(d[i+k]-l)*0.45;
    if(l<110){const s=(110-l)/110; d[i]-=s*2; d[i+1]+=s*3; d[i+2]+=s*10;}
    if(l>150){const s=(l-150)/105; d[i]-=s*4; d[i+2]+=s*12;}
    for(let k=0;k<3;k++) d[i+k]=curve(d[i+k],1.1);
  }),
  dreamy:(d,w,h)=>{
    const blur=boxBlur(d,w,h,4);
    each(d,i=>{
      for(let k=0;k<3;k++){
        const base=d[i+k], sc=255-(255-base)*(255-blur[i+k])/255; // screen-blend halation
        const v=base*0.6+sc*0.4;
        d[i+k]=curve(v,0.85)*0.78+28; // soft contrast, lifted blacks
      }
    });
  }
};
function boxBlur(src,w,h,r){
  const tmp=new Float32Array(src.length), out=new Uint8ClampedArray(src.length);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    let R=0,G=0,B=0,n=0;
    for(let k=-r;k<=r;k++){const xx=x+k; if(xx<0||xx>=w) continue; const j=(y*w+xx)*4; R+=src[j]; G+=src[j+1]; B+=src[j+2]; n++;}
    const o=(y*w+x)*4; tmp[o]=R/n; tmp[o+1]=G/n; tmp[o+2]=B/n; tmp[o+3]=255;
  }
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    let R=0,G=0,B=0,n=0;
    for(let k=-r;k<=r;k++){const yy=y+k; if(yy<0||yy>=h) continue; const j=(yy*w+x)*4; R+=tmp[j]; G+=tmp[j+1]; B+=tmp[j+2]; n++;}
    const o=(y*w+x)*4; out[o]=R/n; out[o+1]=G/n; out[o+2]=B/n; out[o+3]=255;
  }
  return out;
}

// Canvas overlays drawn on top of each photo: vignettes, flash and light leaks, orange stamps.
export const OVERLAYS={
  sepia:(ctx,w,h)=>{
    const g=ctx.createRadialGradient(w/2,h/2,Math.min(w,h)*0.35,w/2,h/2,Math.max(w,h)*0.75);
    g.addColorStop(0,'rgba(60,30,0,0)'); g.addColorStop(1,'rgba(40,20,0,0.6)');
    ctx.fillStyle=g; ctx.fillRect(0,0,w,h);
  },
  disposable:(ctx,w,h)=>{
    ctx.save(); ctx.globalCompositeOperation='screen';
    const f=ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,Math.max(w,h)*0.6);
    f.addColorStop(0,'rgba(255,255,255,0.35)'); f.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=f; ctx.fillRect(0,0,w,h);
    const L=ctx.createLinearGradient(0,0,w*0.5,h*0.4);
    L.addColorStop(0,'rgba(255,120,30,0.6)'); L.addColorStop(1,'rgba(255,120,30,0)');
    ctx.fillStyle=L; ctx.fillRect(0,0,w,h);
    ctx.restore();
    ctx.save(); ctx.font=`bold ${22*w/600}px Jost, sans-serif`; ctx.fillStyle='#ff8a1f'; ctx.textAlign='right';
    ctx.fillText(new Date().toLocaleDateString(), w-w*0.027, h-h*0.036); ctx.restore();
  }
};

export function addGrain(ctx,w,h,amt){
  if(amt<=0) return;
  const id=ctx.getImageData(0,0,w,h), d=id.data;
  for(let i=0;i<d.length;i+=4){
    const n=(Math.random()-0.5)*amt*2.2;
    d[i]+=n; d[i+1]+=n; d[i+2]+=n;
  }
  ctx.putImageData(id,0,0);
}

