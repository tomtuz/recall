import { C, clamp, span, text } from "../kit/draw.js";

// One lump of clay as a distance field: a cup that fills up and shrinks into its own handle. The hole never closes.
const light = `
float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float can(vec3 p,float r,float h,float e){vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r,h)+e;return min(max(d.x,d.y),0.)+length(max(d,0.))-e;}
float fill,melt,glaze;
float ringR(){return mix(.52,.86,melt);}
vec3 ringAt(){return vec3(mix(1.12,.25,melt),0.,0.);}
float ring(vec3 p){p-=ringAt();vec2 q=vec2(length(p.xy)-ringR(),p.z);return length(q)-mix(.155,.43,melt);}
float map(vec3 p){vec3 end=ringAt()-vec3(ringR(),0,0);vec3 b=p-mix(vec3(-.25,0,0),end,melt);
float small=mix(1.,.3,melt);float cup=can(b,.98*small,1.02*small,.1*small+.16*melt);
float d=smin(cup,ring(p),mix(.12,.3,sin(melt*3.1416)*.8));
float deep=mix(-.78,1.2,fill);vec3 q=b-vec3(0,deep+1.5,0);
float hollow=can(q,.82*small,1.5,.12);return melt>.0?d:-smin(-d,hollow,.06);}
vec3 slope(vec3 p){vec2 e=vec2(.002,0);return normalize(vec3(map(p+e.xyy)-map(p-e.xyy),map(p+e.yxy)-map(p-e.yxy),map(p+e.yyx)-map(p-e.yyx)));}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){vec2 p=(gl_FragCoord.xy/size-.5)*vec2(480,280)/140.;p.y-=.08;
fill=smoothstep(4.,34.,value);melt=smoothstep(34.,82.,value);glaze=smoothstep(80.,97.,value);
vec3 bg=mix(vec3(.12,.17,.34),vec3(.035,.055,.12),smoothstep(0.,1.7,length(p-vec2(0,.1))));
float a=sin(time*.7)*.34+mix(.12,.0,melt),lift=mix(.5,.34,melt);
vec3 eye=vec3(sin(a)*cos(lift),sin(lift),cos(a)*cos(lift))*6.4,aim=vec3(.22,0,0);
vec3 f=normalize(aim-eye),s=normalize(cross(f,vec3(0,1,0))),u=cross(s,f),v=normalize(f*3.35+s*p.x+u*p.y);
float t=4.,d=1.,near=9.;for(int i=0;i<72;i++){d=map(eye+v*t);near=min(near,d);t+=d*.85;if(d<.0015||t>10.)break;}
vec3 c=bg;float px=3.6/size.y;
if(d<.02){vec3 at=eye+v*t,n=slope(at);vec3 sun=normalize(vec3(-.55,.75,.6));
float day=max(dot(n,sun),0.),fillin=.5+.5*n.y;float dark=clamp(map(at+n*.18)/.18,0.,1.)*.6+.4;
float sh=1.,q=.06;for(int i=0;i<14;i++){float m=map(at+sun*q);sh=min(sh,9.*m/q);q+=clamp(m,.05,.3);}sh=clamp(sh,0.,1.);
vec3 clay=vec3(.23,.62,.57),dough=vec3(.83,.53,.25);vec3 base=mix(clay,dough,smoothstep(.55,1.,melt));
vec3 r=at-ringAt();float ang=atan(r.y,r.x);float edge=.06+.05*sin(ang*7.)+.03*sin(ang*11.+1.);
float ice=smoothstep(edge-.012,edge+.012,r.z-mix(.6,.0,glaze))*step(.001,glaze);
vec2 grid=vec2(ang*7.,(length(r.xy)-ringR())*7.5);vec2 g=floor(grid);vec2 w=fract(grid)-.5;float tw=hash(g)*6.28;w=mat2(cos(tw),-sin(tw),sin(tw),cos(tw))*w;
float bit=step(.42,hash(g+3.))*smoothstep(.05,.0,length(vec2(max(abs(w.x)-.2,0.),w.y))-.075);
vec3 sweet=hash(g+5.)<.33?vec3(1.,.85,.4):hash(g+5.)<.66?vec3(.55,.9,.85):vec3(1.,.97,.92);
vec3 pink=mix(vec3(.93,.42,.52),sweet,bit*smoothstep(.7,1.,glaze));base=mix(base,pink,ice);
float shine=pow(max(dot(reflect(v,n),sun),0.),mix(38.,60.,ice))*mix(.45,.6,ice);
c=base*(day*sh*.95*vec3(1.,.95,.86)+fillin*.34*dark*vec3(.62,.75,1.))+shine*sh+pow(1.-max(dot(n,-v),0.),3.)*vec3(.35,.5,.8)*.35;}
colour=vec4(pow(c,vec3(.92)),1);}`;

export default {
  id: "mug",
  question: "Why do mathematicians say a mug and a doughnut are the same?",
  answer: "**Both have exactly one hole.** A mug made of soft clay could be pressed into a ring without tearing or gluing. This study of shapes is topology.",
  alt: "A clay mug fills up, shrinks into its own handle and becomes a doughnut; the one hole stays open all the time",
  seconds: 14,
  still: 0.29,
  control: { label: "Press the clay", min: 0, max: 100, step: 1, show: (v) => `${Math.round(v)}%`, auto: (u) => 100 * (span(u, 0, 0.42) - span(u, 0.68, 0.96)) },
  light,
  most: 720,
  fps: 30,
  svg: text(240, 266, "", { size: 21, at: "middle", fill: C.cream, part: "says" }),
  moves: [{ part: "says", at: (_, v) => ({ text: v < 8 ? "One hole: the handle" : v > 92 ? "Still one hole" : "Nothing tears, nothing is glued", o: clamp(Math.min(Math.abs(v - 8), Math.abs(v - 92)) / 4) }) }],
};
