import { C, text } from "../kit/draw.js";

// Two stones in still water, seen from above. The slope of the water catches the light.
const light = `
vec3 wave(vec2 p,vec2 from){vec2 d=p-from;float r=length(d)+.001;float a=.16*r-time*4.;float f=exp(-r*.0042)*smoothstep(0.,16.,r);
return vec3(sin(a)*f,cos(a)*.16*f*d/r);}
void main(){vec2 p=(gl_FragCoord.xy/size-.5)*vec2(480,280);p.y=-p.y;
vec3 w=wave(p,vec2(-value*.5,18))+wave(p,vec2(value*.5,18));
vec3 n=normalize(vec3(-w.yz*2.6,1));
vec3 sun=normalize(vec3(-.5,-.62,.62));
float lit=max(dot(n,sun),0.);float shine=pow(max(dot(reflect(-sun,n),vec3(0,0,1)),0.),26.);
vec3 deep=vec3(.03,.12,.22),sea=vec3(.13,.5,.58);
vec3 c=mix(deep,sea,smoothstep(.25,1.,lit+w.x*.13));
c+=vec3(1.,.78,.45)*shine*.85;
c*=1.-.5*dot(p/vec2(300,190),p/vec2(300,190));
colour=vec4(c,1);}`;

export default {
  id: "ripples",
  question: "Can two waves add up to nothing?",
  answer: "**Yes.** Where a crest meets a dip they cancel, and the water stays flat. Noise-cancelling headphones do this with sound.",
  alt: "Rings from two stones cross and leave flat lanes between them",
  about: "Move the stones apart and count the flat lanes.",
  seconds: 20,
  still: 0.2,
  control: {
    label: "Gap",
    min: 20,
    max: 220,
    step: 1,
    show: (v) => String(Math.round(v)),
    auto: (u) => 120 - 75 * Math.cos(u * Math.PI * 2),
  },
  light,
  svg: `<g data-m="left"><circle r="5" fill="${C.cream}" stroke="#04101f" stroke-width="2"/></g><g data-m="right"><circle r="5" fill="${C.cream}" stroke="#04101f" stroke-width="2"/></g>
${text(240, 28, "flat lanes: the waves cancel", { size: 21, at: "middle", fill: C.cream })}`,
  moves: [
    { part: "left", at: (_, gap) => ({ x: 240 - gap / 2, y: 158 }) },
    { part: "right", at: (_, gap) => ({ x: 240 + gap / 2, y: 158 }) },
  ],
};
