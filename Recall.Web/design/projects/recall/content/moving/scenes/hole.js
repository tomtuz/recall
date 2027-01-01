import { C, mix, text } from "../kit/draw.js";

// Every dot follows one ray of light back past the black hole (Schwarzschild, its radius = 1). The gas is a flat disc.
const light = `
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float streak(float r,float a,float t){float m=mod(a+t*6.2*pow(r,-1.5),6.2832)*1.9;
return mix(noise(vec2(r*2.6,m+11.938)),noise(vec2(r*2.6,m)),smoothstep(0.,11.938,m));}
vec4 gas(vec3 at,vec3 ray){float r=length(at.xz);
float edge=smoothstep(2.5,3.1,r)*smoothstep(8.4,5.,r);if(edge<=0.)return vec4(0);
float a=atan(at.z,at.x),beat=fract(time/9.);
float bands=.55+.45*noise(vec2(r*3.6,2.))*1.2;
float wisps=mix(streak(r,a,beat*9.),streak(r,a+2.,fract(beat+.5)*9.),abs(beat*2.-1.));
vec3 flow=normalize(vec3(-at.z,0,at.x));float speed=sqrt(.5/r);
float beam=pow(1./(1.+dot(flow,ray)*speed),3.2);
float behind=mod(a+time*1.05+3.6,6.2832);
float knot=exp(-behind*1.5)*smoothstep(0.,.12,behind)*exp(-pow((r-3.9)/.85,2.));
float heat=pow(3./r,1.7)*beam*(.45+bands*.55)*(.3+wisps*1.3)+knot*2.6*beam;
vec3 c=mix(vec3(.75,.16,.05),vec3(1.,.55,.16),smoothstep(.1,.75,heat));c=mix(c,vec3(1.,.93,.78),smoothstep(.75,2.1,heat));
return vec4(c*(.35+heat*1.15),1.)*edge*vec4(1,1,1,.82);}
void main(){vec2 p=(gl_FragCoord.xy/size-.5)*vec2(480,280)/140.;
float t=radians(value);vec3 eye=vec3(0,sin(t),cos(t))*17.;
vec3 f=-normalize(eye),s=vec3(1,0,0),u=cross(s,f);
vec3 v=normalize(f*2.05+s*p.x+u*p.y),at=eye,aim=v;float h=dot(cross(at,v),cross(at,v));
vec3 c=vec3(0);float left=1.,near=99.;int met=0;bool gone=false;
for(int i=0;i<190;i++){float r=length(at);near=min(near,r);if(r<1.02){gone=true;break;}if(r>19.)break;
float d=clamp((r-.95)*.12,.02,1.);vec3 was=at;
v+=-1.5*h*at/pow(r,5.)*d;at+=v*d;
if(was.y*at.y<0.&&met++<2){vec4 g=gas(mix(was,at,was.y/(was.y-at.y)),normalize(v));c+=left*g.rgb;left*=1.-g.a;if(left<.03)break;}}
if(!gone){vec3 w=normalize(v);vec2 q=vec2(atan(w.x,-w.z)*1.4,w.y*1.6)*24.;vec2 g=floor(q);
float star=step(.95,hash(g))*smoothstep(.75,.95,dot(w,aim))*smoothstep(.13,.0,length(fract(q)-.3-.4*vec2(hash(g+4.),hash(g+7.))));
c+=left*vec3(1.,.6,.26)*smoothstep(1.86,1.52,near)*.75;c+=left*(vec3(.022,.03,.062)+star*vec3(.8,.86,1.)*.8);}
c=c/(1.+c*.32);colour=vec4(pow(c,vec3(.86)),1);}`;

const LOW = 7;
const HIGH = 74;
// there and back at an even pace, so that it turns from the first moment
const swing = (u) => 0.5 - Math.asin(0.96 * Math.cos(u * Math.PI * 2)) / (2 * Math.asin(0.96));
export default {
  id: "hole",
  question: "What does the first photo of a black hole really show?",
  answer: "**Its shadow, ringed by glowing gas.** The 2019 picture shows M87*, as heavy as 6.5 billion Suns.",
  alt: "Glowing gas circles a black disc; light from behind it bends over the top, and seen from above it is a bright ring",
  seconds: 18,
  still: 0.09,
  control: { label: "View", min: LOW, max: HIGH, step: 1, show: (v) => `${Math.round(v)}°`, auto: (u) => mix(LOW, HIGH, swing(u + 0.06)) },
  light,
  most: 640,
  fps: 30,
  svg: text(24, 254, "", { size: 21, fill: C.cream, part: "says" }),
  moves: [{ part: "says", at: (_, v) => ({ text: v > 58 ? "From above: the ring in the photo" : "From the side: light bends over the top", o: Math.min(1, Math.abs(v - 58) / 6) }) }],
};
