// The whole picture is one fragment shader. A pixel's ray lands on the sheet (flat, rolled or a ball: only where it
// lands changes, there is no lighting anywhere), the zone it lands in gives up to four line families, they are
// XOR-ed, and one threshold makes ink of it. world/field.js does the same sums on the CPU for the rules.
import { GLSL_DEFS } from '../world/layout.js';

export const VERT = `#version 300 es
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.-1.,0.,1.); }
`;

export const FRAG = `#version 300 es
precision highp float;
precision highp int;
${GLSL_DEFS}
layout(std140) uniform Block { vec4 uZ[NZ*ZV]; vec4 uF[FV]; };
uniform sampler2D uMask;
out vec4 outColor;
const float TAU=6.28318530718, PI=3.14159265359;

mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
float tri(float x){ return 1.-4.*abs(fract(x)-.5); }
float aaOf(float sd){ return clamp(.5+sd/max(fwidth(sd),1e-6),0.,1.); }
float boil(vec2 x,float t,float seed){
  return .34*(sin(x.x*1.9+x.y*.7+t*.6+seed)+sin(-x.x*.9+x.y*2.1-t*.45+seed*2.3)
    +.6*sin(x.x*3.3-x.y*2.6+t*1.05+seed*3.1)+.4*sin(x.y*4.1+x.x*1.3-t*.85+seed*.6));
}
vec3 poleOf(vec4 p,vec2 X){
  vec2 v=X-p.xy; float r=length(v),q=p.z;
  if(q!=0.){ vec2 a=abs(v); float alt=q>0.?max(a.x,a.y):(a.x+a.y)*.70710678; r=mix(r,alt,abs(q)); }
  r=max(r,1e-5);
  return vec3(r,log(r),atan(v.y,v.x)/TAU);
}

// ---------------------------------------------------------------- a zone's families: phase, gradient, duty
float gPh[FAM],gGn[FAM],gDu[FAM]; vec2 gGr[FAM]; bool gOn[FAM];

void prepare(int b,vec2 P,bool seam){
  vec4 v=uZ[b+I_view];
  vec2 X=rot(-v.z)*(P-v.xy)/max(v.w,1e-5);

  vec4 w=uZ[b+I_fold];
  if(w.x>=2.){ vec2 c=X-w.zw; float sec=TAU/w.x,th=abs(mod(atan(c.y,c.x)+w.y,sec)-.5*sec); X=w.zw+length(c)*vec2(cos(th),sin(th)); }
  w=uZ[b+I_lens];
  if(w.x!=1.){ vec2 c=X-w.yz; float r=max(length(c),1e-5); X=w.yz+c*(w.w*pow(r,w.x)/r); }
  w=uZ[b+I_swirl]; float tw=uZ[b+I_shape2].z;
  if(w.x!=0.||tw!=0.){ vec2 c=X-w.zw; float r2=dot(c,c); X=w.zw+rot(w.x*exp(-r2/max(w.y*w.y,1e-5))+tw*.5*log(r2+1e-6))*c; }
  w=uZ[b+I_bulge];
  if(w.x!=0.){ vec2 c=X-w.zw; X=w.zw+c/(1.+w.x*exp(-dot(c,c)/max(w.y*w.y,1e-5))); }
  w=uZ[b+I_squeeze];
  if(w.x!=0.){ vec2 q=rot(-w.w)*X; q.x+=w.x*atan((q.x-w.y)/max(w.z,1e-4)); X=rot(w.w)*q; }
  w=uZ[b+I_bowtie];
  if(w.x!=0.){ vec2 q=rot(-w.w)*X; q.y=mix(q.y,q.y*(1.+w.y)/(abs(q.x-w.z)+w.y),w.x); X=rot(w.w)*q; }
  w=uZ[b+I_bend1];
  if(w.x!=0.){ vec2 d=vec2(cos(w.w),sin(w.w)); X+=vec2(-d.y,d.x)*w.x*sin(w.y*dot(X,d)+w.z); }
  w=uZ[b+I_bend2];
  if(w.x!=0.){ vec2 d=vec2(cos(w.w),sin(w.w)); X+=vec2(-d.y,d.x)*w.x*sin(w.y*dot(X,d)+w.z); }
  w=uZ[b+I_ripple];
  if(w.x!=0.){ vec2 c=X-uZ[b+I_rippleC].xy; float r=max(length(c),1e-5); X+=c/r*w.x*sin(w.y*r-w.z); }
  w=uZ[b+I_zig];
  if(w.x!=0.){ X.y+=w.x*tri(w.y*X.x+w.z*floor(w.w*X.y)); }

  vec4 P1=uZ[b+I_p1],P2=uZ[b+I_p2];
  vec3 b1=poleOf(P1,X),b2=poleOf(P2,X);
  vec2 dXx=dFdx(X),dXy=dFdy(X);
  vec2 v1=X-P1.xy,v2=X-P2.xy;
  float i1=1./(TAU*max(dot(v1,v1),1e-9)),i2=1./(TAU*max(dot(v2,v2),1e-9));
  // the angle's gradient, exactly: the phase itself jumps where the angle wraps, and that must not show
  vec2 gT1=vec2(v1.x*dXx.y-v1.y*dXx.x,v1.x*dXy.y-v1.y*dXy.x)*i1;
  vec2 gT2=vec2(v2.x*dXx.y-v2.y*dXx.x,v2.x*dXy.y-v2.y*dXy.x)*i2;
  vec4 sh=uZ[b+I_shape],sh2=uZ[b+I_shape2];
  for(int i=0;i<FAM;i++){
    vec4 fa=uZ[b+I_f0a+3*i],fb=uZ[b+I_f0a+3*i+1],fc=uZ[b+I_f0a+3*i+2];
    gOn[i]=fb.w>=.5;
    if(!gOn[i]) continue;
    float sm=fa.x*X.x+fa.y*X.y+fb.x*b1.x+fb.y*b1.y+fc.x*b2.x+fc.y*b2.y;
    if(sh.w!=0.) sm+=sh.w*boil(X*sh2.x,sh2.y,float(i)*2.3+.7);
    vec2 g=vec2(dFdx(sm),dFdy(sm))+fb.z*gT1+fc.z*gT2;
    float gl=length(g);
    if(seam&&gl>.12) g*=.12/gl;       // the one pixel across a jump between two zones isn't a real gradient
    gPh[i]=sm+fb.z*b1.z+fc.z*b2.z+fa.z;
    gGr[i]=g; gGn[i]=max(length(g),1e-5); gDu[i]=fa.w;
  }
}

// ---------------------------------------------------------------- from phases to ink
// The exact box filter of a periodic band centred on fract(x)=.5 that fills h of each cycle; g is cycles per pixel.
float bandI(float x,float h){ float f=floor(x); return f*h+clamp(x-f-.5+.5*h,0.,h); }
float band(float x,float h,float g){ x=fract(x); return clamp((bandI(x+.5*g,h)-bandI(x-.5*g,h))/g,0.,1.); }

// Sharp bands, XOR-ed. o is the second printing's shift, in pixels.
float inkSharp(float th,vec2 o){
  float T=abs(th),P=1.,Q=1.;
  for(int k=0;k<FAM;k++){
    if(!gOn[k]) continue;
    float d=gDu[k],t=T*(1.-smoothstep(.85,1.,abs(d))),x=gPh[k]+dot(gGr[k],o),g=gGn[k];
    float p=band(x,clamp(.5*(1.-t-d),0.,1.),g);       // tri(x)-d >  t
    float q=band(x+.5,clamp(.5*(1.-t+d),0.,1.),g);    // tri(x)-d < -t
    P*=p+q; Q*=p-q;
  }
  return th>=0.?.5*(P+Q):1.-.5*(P-Q);
}
// Dots: the product of the waves, thresholded, with its own gradient.
float inkSoft(float rnd,float th,vec2 o){
  float pr=1.; vec2 gp=vec2(0.); float gmax=1e-5;
  for(int k=0;k<FAM;k++){
    if(!gOn[k]) continue;
    float x=gPh[k],d=gDu[k],fr=fract(x);
    float a=mix(1.-4.*abs(fr-.5),-cos(TAU*x),rnd)-d;
    vec2 da=mix(fr<.5?4.:-4.,TAU*sin(TAU*x),rnd)*gGr[k];
    gp=gp*a+pr*da; pr*=a; gmax=max(gmax,gGn[k]);
  }
  float f=pr+dot(gp,o);
  float wd=sqrt(dot(gp,gp)+400.*gmax*gmax*gmax*gmax+1e-10);     // a floor from the curvature, so a crest can't collapse the ramp
  float c=clamp(.5+(f-th)/wd,0.,1.);
  return mix(c,.5*(1.-th),smoothstep(.25,.5,gmax));              // finer than the pixels: the true average
}

// Dots of a print screen, covering a of the page.
float halftone(vec2 fc,float a,float cell){
  vec2 f=fract(rot(.7854)*fc/cell)-.5;
  float R=sqrt(clamp(a,0.,1.)/PI)*1.45;
  return clamp((R-length(f))*cell+.5,0.,1.)*step(.004,a);
}

void main(){
  vec2 res=uF[F_RES].xy;
  vec2 fc=gl_FragCoord.xy;
  vec2 p=(fc-.5*res)/res.y*2.;
  vec4 cam=uF[F_CAM],cam2=uF[F_CAM2];
  p=rot(cam2.y)*p;
  float sp=sin(cam2.x),cp=cos(cam2.x);
  vec3 fwd=vec3(0.,sp,-cp),up=vec3(0.,cp,sp);
  vec3 rd=normalize(fwd*cam.w+vec3(p.x,0.,0.)+up*p.y),E=cam.xyz;

  // Where the ray meets the sheet. It touches the plane z=0 under the camera's target and curls away from there:
  // K(x^2 [+y^2] + z^2) + 2z = 0, a cylinder or a ball, in the form that is still exact as K goes to 0, where it is the plane.
  float K=cam2.z,kind=cam2.w,sph=kind>1.5?1.:0.;
  vec3 M=vec3(1.,sph,1.);
  float qa=K*dot(rd*M,rd),qb=K*dot(E*M,rd)+rd.z,qc=K*dot(E*M,E)+2.*E.z,disc=qb*qb-qa*qc;
  float den=-qb+sqrt(max(disc,0.));
  bool hit=disc>=0.&&(K<0.||qb<0.)&&den>1e-6;
  float t=hit?qc/den:1e4;
  vec3 X=E+rd*t;
  vec2 q=X.xy;
  if(kind>1.5){ float r=length(X),u=min(.5*abs(K)*r,1.),s=u>1e-4?r*asin(u)/u:r; q=X.xy*(s/max(length(X.xy),1e-6)); }
  else if(kind>.5) q=vec2(atan(K*X.x,1.+K*X.z)/K,X.y);
  vec2 P=uF[F_ORIGIN].xy+q,P0=P;
  float hitc=hit?(K>0.?aaOf(disc/max(abs(qa),1e-4)):1.):0.;

  // what the blot does to the sheet: rings running out, and a lump under it. Only seen, never felt.
  for(int i=0;i<8;i++){
    vec4 r=uF[F_RIPPLES+i];
    if(r.w==0.) continue;
    vec2 d=P-r.xy; float l=length(d),fr=l-r.z,wd=.45+.12*r.z;
    P+=d/max(l,1e-4)*sin(fr*5.5)*exp(-fr*fr/(wd*wd))*r.w*smoothstep(0.,.35,l);
  }
  vec4 pl=uF[F_PLAYER],pl2=uF[F_PLAYER2];
  if(pl.w!=0.){ vec2 d=P-pl.xy; P=pl.xy+d/(1.+pl.w*exp(-dot(d,d)/max(pl2.x*pl2.x,1e-4))); }

  // where the sheet is: a strip with holes in it, eaten from behind
  float cxs=uF[F_STRIP].y,hw=uF[F_STRIP].z;
  for(int i=0;i<7;i++){
    vec4 k0=uF[F_STRIP+i],k1=uF[F_STRIP+i+1];
    if(P0.y>=k0.x){ float u=smoothstep(k0.x,k1.x,P0.y); cxs=mix(k0.y,k1.y,u); hw=mix(k0.z,k1.z,u); }
  }
  vec4 lim=uF[F_LIM];
  float sd=min(hw-abs(P0.x-cxs),min(P0.y-lim.x,lim.y-P0.y));
  for(int i=0;i<8;i++){
    vec4 h=uF[F_HOLES+i];
    if(h.z<=0.) continue;
    sd=min(sd,(length((P0-h.xy)/h.zw)-1.)*min(h.z,h.w));
  }
  vec4 td=uF[F_TIDE];
  float tsd=P0.y-(td.x+td.y*(sin(td.z*P0.x+1.3*td.w)+.5*sin(2.3*td.z*P0.x-2.1*td.w)));
  sd=min(sd,tsd);
  float cover=hitc*aaOf(sd);

  // which zone
  int zi=0,n=int(uF[F_ORIGIN].z);
  for(int i=0;i<NZ;i++){
    if(i>=n) break;
    vec4 s=uZ[i*ZV]; bool inside;
    if(s.x>.5){ vec2 d=P-s.yz; inside=dot(d,d)<s.w*s.w; }
    else {
      vec4 lo=uZ[i*ZV+I_eLo],hi=uZ[i*ZV+I_eHi];
      inside=P.y>=s.y+lo.w*P.x+lo.x*sin(lo.y*P.x+lo.z)&&P.y<s.z+hi.w*P.x+hi.x*sin(hi.y*P.x+hi.z);
    }
    if(inside){ zi=i; break; }
  }
  float zf=float(zi);
  bool seam=fwidth(zf)>0.||fwidth(hitc)>0.;
  int b=zi*ZV;
  prepare(b,P,seam);

  vec4 shp=uZ[b+I_shape];
  float th=shp.y+uF[F_PAPER].w;
  vec2 po=uF[F_INK].w*vec2(cos(uF[F_VOID].w),sin(uF[F_VOID].w));
  float c,c2;
  if(shp.x>0.){ c=inkSoft(shp.x,th,vec2(0.)); c2=po==vec2(0.)?c:inkSoft(shp.x,th,po); }
  else { c=inkSharp(th,vec2(0.)); c2=po==vec2(0.)?c:inkSharp(th,po); }
  if(shp.z>.5){ c=1.-c; c2=1.-c2; }

  // big letters: the pattern in negative inside them
  float mk=uF[F_ORIGIN].w>0.?texture(uMask,fc/res).r*uF[F_ORIGIN].w:0.;
  c=mix(c,1.-c,mk); c2=mix(c2,1.-c2,mk);

  // two printings, one a little off: colour only where they disagree
  vec3 paper=uF[F_PAPER].rgb,ink=uF[F_INK].rgb,f1=uF[F_FRINGE].rgb,f2=max(paper+ink-f1,0.);
  vec3 sheet=paper*c*c2+ink*(1.-c)*(1.-c2)+f1*(1.-c)*c2+f2*c*(1.-c2);

  // under everything: a far sheet in two close tones
  vec3 vd=uF[F_VOID].rgb;
  vec4 bk=uF[F_BACK];
  if(bk.x>.5&&rd.z<-.02){
    float tb=(E.z+bk.y)/(-rd.z);
    vec2 B=(uF[F_ORIGIN].xy*uF[F_BACK2].w+(E+rd*tb).xy)/bk.z;
    float ph,bc;
    if(bk.x<1.5){ ph=length(B)-bk.w; bc=band(ph,.5,max(fwidth(ph),1e-5)); }
    else if(bk.x<2.5){ float a1=B.x+B.y,a2=B.x-B.y+bk.w; float g1=max(fwidth(a1),1e-5),g2=max(fwidth(a2),1e-5); float p1=band(a1,.5,g1),p2=band(a2,.5,g2); bc=p1*p2+(1.-p1)*(1.-p2); }
    else { ph=B.y+.35*sin(B.x*1.3)+bk.w; bc=band(ph,.5,max(fwidth(ph),1e-5)); }
    float far=smoothstep(.02,.3,-rd.z);
    vd=mix(vd,uF[F_BACK2].rgb,bc*far);
  }
  vd=mix(vd,uF[F_MISC].x>.5?paper:vd,mk);

  // the edge that eats the sheet: a line of the accent, and a screen of dots ahead of it
  float line=(1.-smoothstep(.1,.22,tsd))*step(0.,tsd);
  sheet=mix(sheet,uF[F_ACCENT].rgb,line);
  float eat=halftone(fc,1.-smoothstep(.2,2.2,tsd),max(res.y/150.,4.));
  // far off, the sheet thins out through the same screen
  float hz=halftone(fc,smoothstep(lim.z,lim.w,t),max(res.y/150.,4.));
  cover*=(1.-eat)*(1.-hz);

  vec3 col=mix(vd,sheet,cover);
  outColor=vec4(pow(max(col,0.),vec3(1./2.2)),1.);
}
`;
