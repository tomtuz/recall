import { C } from "../kit/draw.js";

// A small 3D world painted by the graphics chip: one ball, one ring, one lamp. The orbit is seen from above.
const LEAN = 0.44; // where the axis points along the orbit
export default {
  id: "uranus",
  question: "Which planet rolls around the Sun on its side?",
  answer: "**Uranus.** Its axis is tilted by about 98°, so each pole gets decades of sunlight, then decades of darkness.",
  alt: "Uranus circles the Sun lying on its side: first one pole is lit for 42 years, then the other",
  seconds: 21,
  still: 0.62,
  light: `
const vec3 up = vec3(.896, -.139, .422);
vec3 view(vec3 w){ return vec3(w.x, w.y*.86 + w.z*.51, w.y*.51 - w.z*.86); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5); }
void main(){
  vec2 p = (gl_FragCoord.xy/size - .5)*vec2(480.,280.) + vec2(0.,8.);
  float aa = 480./size.x;
  vec3 c = mix(vec3(.10,.15,.30), vec3(.035,.06,.13), smoothstep(20.,270.,length(p)));
  vec2 g = floor(p/7.); vec2 o = vec2(hash(g), hash(g+9.))*5.+1.;
  c += step(.955, hash(g+3.))*smoothstep(1.1,.2,length(p-g*7.-o))*.5;
  float orbit = length(p/vec2(148.,148.*.51));
  c += vec3(.32,.42,.66)*smoothstep(1.3*aa,0.,abs(orbit-1.)*148.*mix(.51,1.,abs(p.x)/148.))*.5;
  float turn = value/84.*6.2832;
  vec3 world = vec3(cos(turn), 0., sin(turn))*148.;
  vec3 at = view(world);
  float r = 28.*(1. + at.z/700.);
  float sun = length(p);
  vec3 glow = vec3(1.,.72,.3)*(exp(-max(sun-20.,0.)/13.)*.75 + exp(-max(sun-20.,0.)/46.)*.24);
  vec3 lamp = mix(vec3(1.,.72,.28), vec3(1.,.93,.7), smoothstep(21.,0.,sun));
  bool front = at.z > 0.;
  c += glow;
  if(front) c = mix(c, lamp, smoothstep(21.+aa,21.-aa,sun));
  vec3 L = normalize(view(-world)), A = normalize(view(up));
  vec2 d = (p - at.xy)/r; float px = aa/r;
  float far = length(d);
  float zr = -(d.x*A.x + d.y*A.y)/A.z;
  float ring = length(vec3(d, zr));
  float band = smoothstep(1.62-px*2.,1.62+px*2.,ring)*smoothstep(1.80+px*2.,1.80-px*2.,ring)*.62;
  c = mix(c, vec3(.74,.86,.92), (zr<0. ? band : 0.));
  float along = dot(d, normalize(A.xy)), side = abs(dot(d, vec2(-A.y,A.x)/length(A.xy)));
  float reach = 1.42*length(A.xy);
  float rod = smoothstep(.035+px,.035-px,side)*step(abs(along),reach);
  vec3 rodc = along>0. ? vec3(.98,.74,.32) : vec3(.55,.62,.8);
  c = mix(c, rodc, rod);
  float knob = smoothstep(.1+px,.1-px,length(d - A.xy*1.42));
  c = mix(c, vec3(.98,.74,.32), knob);
  if(far < 1.+px){
    vec3 n = vec3(d, sqrt(max(0.,1.-far*far)));
    float lat = dot(n, A);
    vec3 base = mix(vec3(.50,.79,.84), vec3(.70,.91,.93), .5+.5*sin(lat*17.));
    base = mix(base, vec3(.72,.92,.94), .45);
    base = mix(base, vec3(.98,.78,.40), smoothstep(.86,.88,lat)*.9);
    float day = smoothstep(-.06,.32,dot(n,L));
    vec3 ball = base*(.20 + .85*day) + vec3(.05,.10,.2)*(1.-day)*pow(far,3.);
    ball += vec3(1.)*pow(max(0.,dot(reflect(-L,n),vec3(0.,0.,1.))),24.)*.16;
    c = mix(c, ball, smoothstep(1.+px,1.-px,far));
    if(A.z > 0.) c = mix(c, vec3(.98,.74,.32), max(knob, rod*step(length(A.xy)*.98, along)));
  }
  c = mix(c, vec3(.80,.90,.95), (zr>=0. ? band : 0.));
  if(!front) c = mix(c + glow*.5, lamp, smoothstep(21.+aa,21.-aa,sun));
  colour = vec4(c, 1.);
}`,
  svg: `<text data-m="state" x="24" y="28" font-size="21" fill="${C.cream}">Gold pole: day</text>`,
  control: { label: "Year", min: 0, max: 84, step: 1, show: (v) => Math.round(v), auto: (u) => u * 84 },
  moves: [{ part: "state", at: (_, year) => ({ text: `Gold pole: 42 years of ${Math.cos((year / 84) * 2 * Math.PI - LEAN) < 0 ? "light" : "dark"}` }) }],
};
