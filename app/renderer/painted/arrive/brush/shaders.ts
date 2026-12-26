// What the chip does with linen, brushes and the light on wet paint.

/** Texels in a row of the pictures that hold strokes and their points. */
export const ACROSS = 1024;
/** Texels for one stroke. */
export const STROKE_TEXELS = 6;

const NOISE = `
  float H(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
  float n1(float x,float c){ float i=floor(x),f=x-i; f=f*f*(3.-2.*f); return mix(H(vec3(i,c,1.7)),H(vec3(i+1.,c,1.7)),f); }
  float n2(vec2 q,float c){ vec2 i=floor(q),f=q-i; f=f*f*(3.-2.*f); return mix(mix(H(vec3(i,c)),H(vec3(i+vec2(1,0),c)),f.x),mix(H(vec3(i+vec2(0,1),c)),H(vec3(i+1.,c)),f.x),f.y); }`;

/** One triangle over everything. */
export const WHOLE = `#version 300 es
out vec2 s;
void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); s=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;

/** Linen: threads of uneven strength that wander. */
export const LINEN = `#version 300 es
precision highp float;
in vec2 s; out vec4 o; uniform vec2 uSize; uniform float uUnit; ${NOISE}
void main(){
  vec2 q=s*uSize; float U=uUnit,t=3.5*U;
  float x=q.x/t+(n2(q/vec2(34,60)/U,1.)-.5)*3.4+(n2(q/vec2(9,300)/U,2.)-.5)*1.5;
  float y=q.y/t+(n2(q/vec2(60,34)/U,3.)-.5)*3.4+(n2(q/vec2(300,9)/U,4.)-.5)*1.5;
  float warp=.5+.5*cos(6.2832*x),weft=.5+.5*cos(6.2832*y);
  float a=.35+.65*n2(q/vec2(5,420)/U,5.),b=.35+.65*n2(q/vec2(420,5)/U,6.),over=.5+.5*sin(3.1416*x)*sin(3.1416*y);
  float g=(warp*a*over+weft*b*(1.-over))*(.45+.55*n2(q/vec2(90,70)/U,7.))+.62*n2(q/3.4/U,8.)+.40*n2(q/vec2(12,9)/U,9.);
  o=vec4(clamp((g-.34)/(1.18-.34),0.,1.));
}`;

/** One stroke is one rectangle round it. Strokes lie in a ring of \`uMost\`. */
export const STROKE = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uStrokes; uniform int uFirst,uMost; uniform float uFrom,uTo,uScale; uniform vec2 uSize;
uniform vec2 uAgain; // which time a stroke is laid, and how much lighter or deeper it may be then
out vec2 P; flat out vec4 A,B,Ca,Cb; flat out vec2 D; flat out ivec3 K;
void main(){
  int i=(uFirst+gl_InstanceID)%uMost; vec4 t[${STROKE_TEXELS}];
  for(int k=0;k<${STROKE_TEXELS};k++){ int j=i*${STROKE_TEXELS}+k; t[k]=texelFetch(uStrokes,ivec2(j%${ACROSS},j/${ACROSS}),0); }
  float d=t[2].y-t[2].x,a=(uFrom-t[2].x)/d,b=(uTo-t[2].x)/d;
  gl_Position=vec4(2.,2.,2.,1.); P=vec2(0);
  A=vec4(t[1].z,t[1].w+uAgain.x,t[2].z,t[2].w); B=t[3]; Ca=t[4]; Cb=t[5];
  D=vec2(a<=0.?-1e-6:a,b>=1.?1.000001:b); K=ivec3(int(t[1].x),int(t[1].y),int(t[3].w));
  if(b<=0.||a>=1.) return;
  vec2 aside=vec2(0);
  if(uAgain.y>0.){ // it lies a little beside the first one, too, or nobody would see it
    vec3 h=fract(sin(vec3(1.,2.7,5.3)*(t[1].w*7.1+uAgain.x*3.3+float(i)*.37))*43758.5)-.5;
    Ca.rgb*=1.+h.x*2.*uAgain.y; Cb.rgb*=1.+h.x*2.*uAgain.y; aside=h.yz*t[1].z*.22; }
  vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1); P=mix(t[0].xy,t[0].zw,c);
  gl_Position=vec4((P+aside)*uScale/uSize*2.-1.,0.,1.);
}`;

/** The hairs of a brush, or the lead of a pencil. \`../hand/canvas.ts\` believes the same of them, more coarsely. Only the planes of a map it does not know, for it never sees one. */
export const BRISTLES = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 P; flat in vec4 A,B,Ca,Cb; flat in vec2 D; flat in ivec3 K;
layout(location=0) out vec4 o; layout(location=1) out vec4 z;
uniform sampler2D uPoints,uWeave,uThick; uniform float uScale,uUnit; ${NOISE}
vec4 pt(int i){ return texelFetch(uPoints,ivec2(i%${ACROSS},i/${ACROSS}),0); }
void main(){
  float w=A.x,ph=A.y,load=A.z,dry=A.w,pick=B.x,body=B.y,wet=B.z,U=uUnit; int n=K.y;
  bool pencil=(K.z&1)>0,flatb=(K.z&2)>0; float px=1./uScale;
  if((K.z&4)>0){ // a plane: the way goes round it, and the hairs run along its first side
    vec2 o0=pt(K.x).xy,a=normalize(pt(K.x+1).xy-o0); float near=1e12,t0=1e9,t1=-1e9; bool isIn=false;
    for(int i=0;i<n;i++){
      vec2 p=pt(K.x+i).xy,d=pt(K.x+(i+1)%n).xy-p,e=P-p; float t=dot(p-o0,a); t0=min(t0,t); t1=max(t1,t);
      vec2 h=e-clamp(dot(e,d)/(dot(d,d)+1e-9),0.,1.)*d; near=min(near,dot(h,h));
      if((p.y>P.y)!=(p.y+d.y>P.y)&&e.x<d.x*e.y/d.y) isIn=!isIn; }
    float s=dot(P-o0,a),v=a.x*(P.y-o0.y)-a.y*(P.x-o0.x),g=clamp((s-t0)/(t1-t0+1e-6),0.,1.); if(g<=D.x||g>D.y) discard;
    float d=sqrt(near)*(isIn?1.:-1.)+w*.5+(n1((s+v*.7)/(9.*U)+ph,ph+9.)-.5)*1.1*U,rim=clamp(d*uScale+.5,0.,1.); if(rim<=0.) discard;
    float k=n1(v/(3.4*U)+ph,ph)*.62+n1(v/(1.5*U)+ph*3.1,ph+5.)*.38,weave=texelFetch(uWeave,ivec2(P*uScale),0).r,thick=texelFetch(uThick,ivec2(P*uScale),0).r;
    float q=load*(1.-dry*pow(g,1.5))+(k-.5)*.95*(.35+.65*dry),tooth=(1.-weave)*(1.-min(.75,thick*1.5)),cov=clamp((q-(.10+.58*tooth))/.30,0.,1.)*rim,e=cov*(1.-pick);
    o=vec4(mix(Ca.rgb,Cb.rgb,g)*(1.+.075*(k-.5))*e,e); z=vec4(cov*body*(.25+.95*k+.4*max(0.,1.-d/(2.2*U))),0.,0.,.55*cov); return; }
  float R=w*.5,ext=R*(flatb?.30:.45),T=pt(K.x+n-1).z+1e-6,full=T+2.*ext; if(pencil) ext=0.;
  float best=1e12,s=0.,v=0.; vec4 p=pt(K.x);
  for(int i=0;i<n-1;i++){
    vec4 q=pt(K.x+i+1); vec2 d=q.xy-p.xy,e; float l2=dot(d,d)+1e-9,l=sqrt(l2),h=dot(P-p.xy,d)/l2,over=0.,m;
    if(i==0&&h<0.) over=-h*l; else if(i==n-2&&h>1.) over=(h-1.)*l;
    if(over>0.&&flatb){ if(over>ext*2.2){ p=q; continue; } e=P-p.xy-h*d; m=dot(e,e)+over*over*.03; }
    else { h=min(i==n-2?1.+ext/l:1.,max(i==0?-ext/l:0.,h)); e=P-p.xy-h*d; m=dot(e,e); }
    if(m<best){ best=m; s=p.z+h*l; v=(d.x*e.y-d.y*e.x)/l; } p=q; }
  vec2 at=P*uScale; float weave=texelFetch(uWeave,ivec2(at),0).r;
  if(pencil){ // it bears down and lets go, and only touches the tops of the weave
    float q=clamp(s/T,0.,1.); if(q<=D.x||q>D.y) discard;
    float pr=(.45+.75*n1(q*T/75.+ph,ph))*min(1.,q*9.+.25)*min(1.,(1.-q)*6.+.12),r=w*(.35+.40*pr);
    float k=clamp((r-sqrt(best))*uScale+.5,0.,1.)*clamp((pr*1.05-.62*(1.-weave))/.35,0.,1.)*.62;
    o=vec4(Ca.rgb*k,k); z=vec4(0); return; }
  if(best>(R+1.)*(R+1.)) discard;
  float g=(s+ext)/full,u=v/R,clump=max(1.,w/(3.4*U)),fine=max(1.,w/(1.5*U));
  float k=n1((u+1.)*clump*.5+ph,ph)*.62+n1((u+1.)*fine*.5+ph*3.1,ph+5.)*.38;
  float lag=(.5-n1((u+1.)*2.3+ph,ph+4.))*R*.70+(.5-k)*min(R*.22,7.*U)+u*u*R*.30,pr=(s+ext+lag)/full;
  if((pr>1.||pr<=D.x||pr>D.y)&&!(D.x<=0.&&pr<=0.)) discard;
  float soft=n1((u+1.)*1.7+ph*1.7,ph+3.);
  if(flatb&&s+ext<R*(.06+.34*(1.-soft)+min(.10,1.6*U/R)*(1.-k)+.26*u*(ph>45.?1.:-1.)+.16*u*u)) discard;
  float press=min(1.,(flatb?.90:.60)+g*2.6)*min(1.,.62+(1.-g)*2.4),r=R*press*(1.+.10*(n1(s/(w*.9)+ph,ph+9.)-.5)),d=sqrt(best);
  if(d>r+.5*px) discard;
  float thick=texelFetch(uThick,ivec2(at),0).r,au=min(1.,d/r);
  float q=load*(1.-dry*pow(max(0.,g),1.5))+(k-.5)*.95*(.35+.65*dry)-.30*pow(au,5.),tooth=(1.-weave)*(1.-min(.75,thick*1.5));
  float cov=clamp((q-(.10+.58*tooth))/.30,0.,1.)*clamp((r-d)*uScale+.5,0.,1.);
  if(wet>0.) cov*=pow(max(0.,1.-au*au),wet*.9)*(.80+.2*k); if(cov<=0.) discard;
  vec3 c=mix(Ca.rgb,Cb.rgb,clamp(g,0.,1.))*(1.+.075*(k-.5)); float e=cov*(1.-pick),ridge=au<.99?.55*max(0.,(au-.74)/.26):0.;
  o=vec4(c*e,e); z=vec4(cov*body*(.25+.95*k+ridge),0.,0.,.55*cov);
}`;

export const HUNG = `#version 300 es
out vec2 v;
void main(){ v=vec2(gl_VertexID&1,gl_VertexID>>1); gl_Position=vec4(v.x*2.-1.,1.-v.y*2.,0.,1.); }`;

/** The canvas in the light of the room. The strokes have the hour in them already, so it is dimmed less than what stands round it. */
export const LIT = `#version 300 es
precision highp float;
in vec2 v; out vec4 o; uniform sampler2D uPaint,uThick,uWeave,uGlow; uniform vec2 uTexel; uniform float uUnit,uAspect; uniform vec4 uRoom; uniform vec3 uTint;
float hgt(vec2 q){ float z=texture(uThick,q).r; return z+texture(uWeave,q).r*.13*clamp(1.-z*1.6,.15,1.); }
void main(){
  vec2 t=uTexel*uUnit,q=clamp(v,uTexel,1.-uTexel); vec4 c=texture(uPaint,q);
  float a=hgt(q+vec2(-t.x,-t.y)),b=hgt(q+vec2(0,-t.y)),d=hgt(q+vec2(t.x,-t.y)),e=hgt(q+vec2(-t.x,0)),f=hgt(q+vec2(t.x,0)),g=hgt(q+vec2(-t.x,t.y)),h=hgt(q+vec2(0,t.y)),i=hgt(q+t);
  float l=clamp(((d+2.*f+i-a-2.*e-g)*.85+(g+2.*h+i-a-2.*b-d)*.62)/8.,-.22,.22);
  float k=texture(uGlow,mix(uRoom.xy,uRoom.zw,v)).r,edge=min(min(v.x,3.*(1.-v.x))*uAspect,min(v.y,3.*(1.-v.y)));
  vec3 light=mix(vec3(.90,.92,.95),vec3(1.12,1.085,1.01),k)*(1.-.24*exp(-edge/.012))*pow(uTint,vec3(.35));
  o=vec4((c.rgb*(1.+l*.5)+max(l-.07,0.)*.10*c.a)*light,c.a);
}`;
