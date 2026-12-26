/* Monk 星空层 monk-sky v3（2026-12-22）—— 各服务页首屏背后的那颗星球。规范见 ui/README.md「星空层」。
   <html data-planet="gpt"> 决定是哪颗，和 universe.monk.party 星图上的是同一颗（表面代码由 tools/sky-surfaces.mjs 从 public/cosmos.js 抄过来，别手改标记之间的内容）；
   data-planet="monk" 是黑洞，只给 Monk API 自己的页面用。data-planet-at="top" 用在居中的首屏，星球从页面顶上露出下半边。
   为什么在手机上也跑得动：表面只在打开时「烤」一次贴图，黑洞的光路也只算一次，之后每帧只是查表。
   什么时候画：每秒最多 30 帧；滚出首屏、切到别的标签页就停；弱设备和「减少动态效果」只画一帧；还是慢就降分辨率，再慢就停在静止画面。
   没有 WebGL2：只剩星点，页面照常用。对外：window.MonkSky = { freeze(t) }（截图用） */
(function () {
'use strict';
var D = document, H = D.documentElement, id = H.getAttribute('data-planet');
if (!id || window.MonkSky) return;

/* <surfaces> */
var NOISE = "float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}\nfloat h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}\nvec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}\nfloat n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);\n return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),\n            mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}\nfloat fb(vec3 p,int o){float a=.5,s=0.;for(int i=0;i<o;i++){s+=a*n3(p);p=p.yzx*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s;}\nvec3 vor(vec3 p){vec3 i=floor(p),f=fract(p);float a=9.,b=9.;float id=0.;for(int z=-1;z<2;z++)for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec3 g=vec3(x,y,z),o=h33(i+g);float d=dot(g+o-f,g+o-f);if(d<a){b=a;a=d;id=o.x;}else if(d<b)b=d;}return vec3(sqrt(a),sqrt(b),id);}\nfloat crat(vec3 p,float s){vec3 v=vor(p*s);float w=.20+.20*v.z,r=v.x/w;return (r<1.?(r*r-.72)*.9:exp(-(r-1.)*4.)*.252)*smoothstep(.04,.30,v.y-v.x)*(.5+.9*v.z);}\n";
var NOC = 'float C(vec3 q){return 0.;}\n', NOR = 'float RING(float r,float a){return 0.;}\n';
var SURF = {
  _default: `#define BUMP .10
float H(vec3 q){return fb(q*3.+PP.z,OCT);}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){a=mix(mix(C3,C2,smoothstep(.25,.6,h)),C1,smoothstep(.6,.8,h));e=vec3(0);g=.05;}` + NOC + NOR,
  // ChatGPT 激活：绿色气态巨行星，条带被风切开，一只大风暴眼
  gpt: `#define BUMP .035
vec3 fl(vec3 q){float a=T*.05*(1.-abs(q.y)*1.2);float c=cos(a),s=sin(a);q.xz=mat2(c,-s,s,c)*q.xz;return q;}
float ed(vec3 q){vec3 o=normalize(vec3(.78,-.34,.52));return length((q-o)*vec3(1.,1.9,1.));}
float H(vec3 q){q=fl(q);float k=exp(-pow(ed(q)*3.4,2.));float an=k*5.5;vec3 o=normalize(vec3(.78,-.34,.52));vec3 r=q-o;q=o+r*cos(an)+cross(o,r)*sin(an);
 float w=fb(vec3(q.x*2.2,q.y*3.,q.z*2.2),OCT-1);w=fb(vec3(q.x*2.,q.y*11.+w*2.6,q.z*2.)+PP.z,OCT);return w*.7+.3*(.5+.5*sin(q.y*17.+w*5.));}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){a=mix(C3*2.2,C2,smoothstep(.26,.52,h));a=mix(a,C1,smoothstep(.52,.78,h));vec3 f=fl(q);a=mix(a,vec3(.96,.98,.86),exp(-pow(ed(f)*5.2,2.))*.55);a*=1.-.35*smoothstep(.55,1.,abs(q.y));e=vec3(0);g=.02;}
float C(vec3 q){return 0.;}
float RING(float r,float a){return smoothstep(1.42,1.45,r)*smoothstep(1.86,1.8,r)*(.18+.30*h21(vec2(floor(r*60.),3.)));}`,
  // Gemini 激活：双子星，两团互相绕转的紫色大理石
  gemini: `#define BUMP .05
float H(vec3 q){vec3 p=q*1.9+PP.z;p+=1.6*vec3(fb(p+T*.025,4),fb(p.yzx+3.1,4),fb(p.zxy+7.7,4));return fb(p*1.35,OCT);}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){float v=pow(1.-abs(2.*h-1.),6.);a=mix(C3*2.,C2,smoothstep(.3,.6,h));a=mix(a,vec3(.36,.62,1.),smoothstep(.55,.74,h)*.75);a=mix(a,C1,v*.55);e=C2*v*.10;g=.28;}` + NOC + NOR,
  // Coffee Token：一杯拿铁，奶泡从极点旋开
  coffee: `#define BUMP .045
vec3 sw(vec3 q,vec3 o,float k,float w){float d=length(q-o),a=k*exp(-d*d*w);return o+(q-o)*cos(a)+cross(o,q-o)*sin(a);}
float H(vec3 q){vec3 p=q;p=sw(p,normalize(vec3(.8,.25,.5)),8.+.25*sin(T*.1),4.2);p=sw(p,normalize(vec3(-.6,-.3,.75)),-7.,5.);p=sw(p,normalize(vec3(-.35,.35,-.85)),9.,4.);p=sw(p,normalize(vec3(.4,-.75,-.4)),-6.,6.);
 float f=fb(p*2.2+PP.z,OCT);return .5+.42*sin(p.y*9.+f*6.5)*.8+.22*(f-.5);}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){a=mix(vec3(.055,.017,.006),vec3(.42,.17,.05),smoothstep(.12,.50,h));a=mix(a,vec3(.98,.86,.68),smoothstep(.52,.80,h));float b=smoothstep(.80,.95,n3(q*60.))*smoothstep(.45,.62,h)*smoothstep(.95,.7,h);a*=1.-.4*b;e=vec3(0);g=.30;}` + NOC + NOR,
  // Skill 库：一块块拼起来的星球，每块都能单独拆装
  skill: `#define BUMP .085
vec3 V(vec3 q){return vor(q*3.6+PP.z);}
float H(vec3 q){vec3 v=V(q);float e=smoothstep(.02,.10,v.y-v.x);return e*(.35+.65*v.z)+.10*fb(q*14.,OCT-2);}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){vec3 v=V(q);float s=smoothstep(.10,.02,v.y-v.x);a=mix(mix(C3*1.6,C2*.62,.15+.7*v.z),C1*.8,step(.84,v.z)*.7);a*=.6+.5*fb(q*14.,3);a*=1.-s*.8;float on=.5+.5*sin(T*.8+v.z*40.);e=vec3(1.4,.62,.12)*(s*.85+step(.86,v.z)*on*.22);g=.35;}` + NOC + NOR,
  // Monk News：一行行滚动的快讯带，背光面亮着字
  news: `#define BUMP .03
float tk(vec3 q,out float on){float y=asin(clamp(q.y,-1.,1.))*13.,k=floor(y);float sp=(h21(vec2(k,2.))-.5)*.5;float x=(atan(q.z,q.x)/PI+T*sp*.12)*17.*sqrt(max(1.-q.y*q.y,.02));float c=floor(x),r=h21(vec2(c,k));float w=smoothstep(.0,.08,fract(x))*smoothstep(1.,.92,fract(x));on=step(.42,r)*w;return smoothstep(.22,.30,fract(y))*smoothstep(.78,.70,fract(y));}
float H(vec3 q){float o;float l=tk(q,o);return .5*fb(q*3.+PP.z,OCT)+.25*l*o;}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){float o;float l=tk(q,o)*o;a=mix(C3*1.2,C2*.34,smoothstep(.12,.42,h));a=mix(a,C1*.8,l*.8);float br=step(.965,h21(vec2(floor(asin(clamp(q.y,-1.,1.))*13.),floor(T*.5))));e=mix(C2*.55,vec3(1.5,.45,.12),br)*l*(.55+br);g=.12;}` + NOC + NOR,
  // Monk 学院：浅海和群岛，每座岛是一门课
  edu: `#define BUMP .13
float H(vec3 q){float h=fb(q*2.7+PP.z,OCT);return max(h,.53)+.02*step(h,.53)*0.;}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){float r=fb(q*2.7+PP.z,OCT);float sea=smoothstep(.535,.525,r);vec3 w=mix(vec3(.004,.07,.10),vec3(.05,.62,.58),smoothstep(.36,.53,r));vec3 l=mix(vec3(.86,.76,.50),vec3(.10,.36,.16),smoothstep(.535,.57,r));l=mix(l,vec3(.80,.86,.78),smoothstep(.66,.74,r));a=mix(l,w,sea);e=vec3(0);g=sea*.75;}
float C(vec3 q){float a=T*.012;q.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*q.xz;return smoothstep(.56,.74,fb(q*vec3(3.2,5.,3.2)+fb(q*4.+9.,3)*1.3,OCT))*.85;}` + NOR,
  // Claude 指南：陶土色的岩石星球，裂谷里透着火光
  claude: `#define BUMP .15
float H(vec3 q){float h=fb(q*2.4+PP.z+.35*fb(q*5.,3),OCT);float k=h*11.,f=fract(k);return mix(h,(floor(k)+smoothstep(.25,.95,f))/11.,.75)+.03*fb(q*22.,OCT-3);}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){float st=h21(vec2(floor(h*26.),4.));a=mix(vec3(.30,.075,.028),vec3(.78,.30,.13),smoothstep(.34,.62,h));a=mix(a,vec3(.95,.66,.44),smoothstep(.60,.74,h));a*=.72+.5*st;float c=smoothstep(.375,.335,h);a=mix(a,vec3(.03,.008,.004),c);float r=fb(q*7.+vec3(0,T*.05,0),4);e=vec3(2.3,.52,.07)*c*smoothstep(.40,.66,r)*1.5;g=.03;}` + NOC + NOR,
  // Claude 墓碑：没有空气的灰色卫星，一层压一层的陨石坑
  rip: `#define BUMP .15
float H(vec3 q){return .45*fb(q*5.+PP.z,OCT)+.55*crat(q+PP.z,2.1)+.32*crat(q+PP.z*2.,5.)+(OC>4.5?.14*crat(q+PP.z*3.,12.):0.);}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){float m=smoothstep(.45,.62,fb(q*1.7+PP.z,4));a=mix(vec3(.40,.38,.36),vec3(.15,.145,.15),m)*(.75+.9*h);e=vec3(0);g=0.;}` + NOC + NOR,
  // AI 投研：等高线地图，一圈圈都是行情
  invest: `#define BUMP .10
float H(vec3 q){return fb(q*2.3+PP.z+vec3(0,T*.006,0),OCT);}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){float k=h*24.,l=smoothstep(.40,.48,abs(fract(k)-.5)),M=smoothstep(.44,.49,abs(fract(k*.2)-.5));a=mix(C3*1.3,C2*.8,smoothstep(.3,.66,h));a=mix(a,C1,smoothstep(.62,.78,h)*.6);e=mix(vec3(.9,.20,.12),vec3(1.3,.75,.35),smoothstep(.4,.7,h))*(l*.34+M*.5);g=.12;}` + NOC + NOR,
  // Muse 邀请码：珍珠一样变色的薄云
  muse: `#define BUMP .03
float H(vec3 q){vec3 p=q*1.7+PP.z;p+=1.9*fb(p+T*.03,4);return fb(p,OCT);}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){vec3 p=.5+.5*cos(6.283*(h*2.1+q.y*.25+vec3(.0,.22,.52)+.1));a=mix(C2*.75,C1,smoothstep(.35,.7,h));a=mix(a,p*vec3(1.,.82,1.),.42);e=C2*.05*h;g=.45;}` + NOC + NOR,
  // 小工具：冰壳，底下有蓝色的裂纹
  tools: `#define BUMP .06
float ck(vec3 q){vec3 p=q+.14*(vec3(n3(q*5.),n3(q*5.+5.),n3(q*5.+9.))-.5);vec3 v=vor(p*2.2+PP.z),u=vor(p*6.1+PP.z);return max(smoothstep(.06,.0,v.y-v.x),.5*smoothstep(.045,.0,u.y-u.x)*smoothstep(.4,.6,n3(q*3.+2.)));}
float H(vec3 q){return .55*fb(q*5.+PP.z,OCT)-.35*ck(q);}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){float c=ck(q),d=fb(q*2.+PP.z+4.,5);a=mix(vec3(.10,.34,.50),vec3(.62,.80,.88),smoothstep(.30,.62,d));a=mix(a,vec3(.88,.95,.98),smoothstep(.24,.36,h)*.6);a=mix(a,vec3(.01,.11,.22),c*.92);e=vec3(.10,.55,.9)*c*.16;g=.75;}` + NOC + NOR,
  // 临时邮箱：来去很快的薄云带，夜里有闪电
  mail: `#define BUMP .025
float H(vec3 q){float s=sin(q.y*9.)*.5;float a=T*.07*s;q.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*q.xz;return fb(vec3(q.x*1.6,q.y*15.+2.*fb(q*4.,3),q.z*1.6)+PP.z,OCT);}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){a=mix(C3*2.4,C2*.9,smoothstep(.28,.55,h));a=mix(a,C1,smoothstep(.55,.72,h));float k=floor(T*2.2);vec3 o=normalize(h33(vec3(k,2.,PP.z))-.5);float f=step(.55,h21(vec2(k,9.)))*exp(-fract(T*2.2)*5.);e=vec3(.7,.95,1.4)*exp(-pow(length(q-o)*3.6,2.))*f*(.4+h)*1.6;g=.03;}` + NOC + NOR,
  // 账号商店：红色仓储星，外面一圈排着队的货箱
  store: `#define BUMP .06
float H(vec3 q){vec3 p=q*2.6+PP.z;p+=.9*fb(p*1.4,4);return fb(vec3(p.x,p.y*2.6,p.z),OCT);}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){a=mix(C3*2.,C2,smoothstep(.28,.56,h));a=mix(a,vec3(1.,.72,.58),smoothstep(.56,.76,h));e=vec3(0);g=.08;}
float C(vec3 q){return 0.;}
float RING(float r,float a){float k=floor((r-1.38)*13.);if(k<0.||k>6.)return 0.;float n=44.+k*5.;float x=(a/(2.*PI)-T*.006*(1.4-k*.09))*n;float f=fract(x),y=fract((r-1.38)*13.);return step(.22,h21(vec2(mod(floor(x),n),k)))*smoothstep(.06,.12,f)*smoothstep(.94,.86,f)*smoothstep(.12,.2,y)*smoothstep(.88,.8,y)*.9;}`,
  // eSIM 出国上网：有海、有云、有城市灯光的蓝色星球
  esim: `#define BUMP .17
float H(vec3 q){float h=fb(q*2.05+PP.z,OCT)+.10*fb(q*9.,OCT-2)-.05;return max(h,.50);}
float ci(vec3 q,float h){vec3 v=vor(q*17.);float a=smoothstep(.5,.62,fb(q*4.5+3.,3));return step(.505,h)*smoothstep(.62,.50,h)*a*(smoothstep(.34,.0,v.x)*1.2+.45*smoothstep(.06,.0,v.y-v.x));}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){float sea=step(h,.5005);float dp=fb(q*2.05+PP.z,4);vec3 w=mix(vec3(.004,.022,.085),vec3(.02,.20,.36),smoothstep(.34,.5,dp));vec3 l=mix(vec3(.09,.20,.06),vec3(.42,.32,.16),smoothstep(.52,.62,h+.10*(n3(q*5.)-.5)));l=mix(l,vec3(.30,.26,.24),smoothstep(.62,.70,h));l=mix(l,vec3(.92,.95,1.),max(smoothstep(.70,.76,h),smoothstep(.80,.90,abs(q.y)+.12*(h-.5))));a=mix(l,w,sea);a=mix(a,vec3(.88,.93,1.),sea*smoothstep(.90,.95,abs(q.y)+.05*n3(q*8.)));
 vec3 L=RM*normalize(-(PC.xyz+(q*RM)*PC.w));e=vec3(1.9,1.05,.42)*ci(q,h)*smoothstep(.08,-.18,dot(q,L));g=sea*.9;}
float C(vec3 q){float a=T*.010;q.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*q.xz;vec3 p=q*vec3(2.4,3.6,2.4);p+=1.3*fb(p*1.2+2.,4);return smoothstep(.54,.80,fb(p,OCT+1))*.93;}` + NOR,
  // 香港号：整颗星球都是夜里的霓虹街区
  hk: `#define BUMP .05
vec3 st(vec3 q){vec3 a=abs(q);vec2 p=a.x>a.y&&a.x>a.z?q.yz/a.x:a.y>a.z?q.xz/a.y:q.xy/a.z;vec2 g=p*9.,i=floor(g),f=fract(g);float r=h21(i+17.),s=1.;if(r>.35){s=2.;g=p*18.;i=floor(g);f=fract(g);r=h21(i+31.);if(r>.55){s=4.;g=p*36.;i=floor(g);f=fract(g);r=h21(i+53.);}}vec2 k=min(f,1.-f);return vec3(min(k.x,k.y)/s,r,h21(i+7.));}
float ld(vec3 q){return smoothstep(.45,.49,fb(q*2.2+PP.z,6));}
float H(vec3 q){vec3 s=st(q);return smoothstep(.02,.035,s.x)*(.15+.85*s.y)*ld(q);}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){vec3 s=st(q);float l=ld(q);float rd=smoothstep(.030,.012,s.x);a=mix(vec3(.012,.012,.040),vec3(.055,.030,.055)+C2*.05*s.z,l);
 vec3 nn=s.y>.42?C2*1.5:s.y>.30?vec3(.2,.8,1.6):vec3(1.7,.9,.3);float w=step(.30,fract(s.x*60.))*step(.60,s.z);float glw=fb(q*3.+9.,4);e=l*(rd*C2*.85*smoothstep(.35,.6,glw)+(1.-rd)*nn*w*.42*(.75+.25*sin(T*1.5+s.y*60.)));e+=C2*l*.05;g=(1.-l)*.9;}` + NOC + NOR,
  // 海外银行卡：金属星球，刻着钞票上那种花纹
  card: `#define BUMP .016
float gl(vec3 q){float a=atan(q.z,q.x),y=q.y,c=sqrt(max(1.-y*y,.0));float l=0.;for(int i=0;i<5;i++){float k=float(i);float w=(sin(a*8.+k*1.257+T*.04)*.5+sin(a*24.-k*2.1)*.16)*.16*c;float t=abs(fract((asin(clamp(y,-1.,1.))/PI*1.+w)*15.+k*.2)-.5);l=max(l,smoothstep(.075,.025,t));}float m=abs(y);return l*smoothstep(.93,.88,m)+smoothstep(.012,.004,abs(m-.905))+smoothstep(.007,.002,abs(m-.93));}
float H(vec3 q){return .55*(1.-gl(q))+.02*fb(q*30.,2);}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){float l=gl(q);float n=fb(q*vec3(2.,9.,2.)+PP.z,4);a=mix(vec3(.74,.45,.10),vec3(.22,.11,.015),l*.9)*(.6+.8*n);e=vec3(0);g=1.;}` + NOC + NOR,
  // 港美股券商：带大光环的蓝色巨行星
  broker: `#define BUMP .02
float H(vec3 q){float w=fb(vec3(q.x*1.5,q.y*4.,q.z*1.5)+T*.01,4);return fb(vec3(q.x*1.2,q.y*8.+w*1.4,q.z*1.2)+PP.z,OCT)*.65+.35*(.5+.5*sin(q.y*21.+w*3.));}
void S(vec3 q,float h,out vec3 a,out vec3 e,out float g){a=mix(C3*2.6,C2*.95,smoothstep(.24,.56,h));a=mix(a,C1,smoothstep(.56,.80,h)*.85);e=vec3(0);g=.03;}
float C(vec3 q){return 0.;}
float RING(float r,float a){float n=.45*h21(vec2(floor(r*90.),1.))+.55*h21(vec2(floor(r*26.),5.));float g=1.-smoothstep(.02,.0,abs(r-1.92)-.022);return smoothstep(1.32,1.38,r)*smoothstep(2.42,2.30,r)*(.18+.78*n)*g;}`,
};
var BODY = { gpt: { tilt: [.35, .2], ring: 1 }, gemini: { moon: .62 }, coffee: { tilt: [.75, .1], spin: .5 }, broker: { tilt: [.42, -.3], ring: 1 }, store: { tilt: [.30, .25], ring: 1 }, edu: { moon: .2 }, esim: { tilt: [.2, .3] }, rip: { spin: .4 }, card: { tilt: [.25, -.2] } };
var LOOK = {"monk":{"c1":"#FDE68A","c2":"#F97316","c3":"#7C2D12","glow":"#F97316","seed":1.7},"gpt":{"c1":"#C6F7E2","c2":"#10A37F","c3":"#03261D","glow":"#34D399","seed":4.01},"gemini":{"c1":"#E0E7FF","c2":"#7C6CF2","c3":"#1E1B4B","glow":"#A78BFA","seed":6.32},"coffee":{"c1":"#F6DDB0","c2":"#C27532","c3":"#2B1308","glow":"#F59E0B","seed":8.63},"skill":{"c1":"#FFEBD6","c2":"#F59E0B","c3":"#3B1D04","glow":"#FBBF24","seed":10.94},"news":{"c1":"#CFFAFE","c2":"#22D3EE","c3":"#083344","glow":"#67E8F9","seed":13.25},"edu":{"c1":"#CCFBF1","c2":"#14B8A6","c3":"#042F2E","glow":"#2DD4BF","seed":15.56},"claude":{"c1":"#FFEDD5","c2":"#C2410C","c3":"#431407","glow":"#FB923C","seed":17.87},"rip":{"c1":"#E7E5E4","c2":"#78716C","c3":"#1C1917","glow":"#F59E0B","seed":20.18},"invest":{"c1":"#FFE1D2","c2":"#E2553B","c3":"#3A0D06","glow":"#FB7185","seed":22.49},"muse":{"c1":"#F1E4FF","c2":"#A855F7","c3":"#1E0B3D","glow":"#C084FC","seed":24.8},"digger":{"c1":"#FFE1D2","c2":"#E2553B","c3":"#3A0D06","glow":"#FB7185","seed":27.11},"stockpool":{"c1":"#ECFCCB","c2":"#84CC16","c3":"#1A2E05","glow":"#A3E635","seed":29.42},"tools":{"c1":"#EFFBFF","c2":"#7FD4E8","c3":"#0B3442","glow":"#7FD4E8","seed":31.73},"img":{"c1":"#E6FFFB","c2":"#5EEAD4","c3":"#073B36","glow":"#5EEAD4","seed":34.04},"mail":{"c1":"#ECFEFF","c2":"#22D3EE","c3":"#083344","glow":"#67E8F9","seed":36.35},"whisper":{"c1":"#EEF0FF","c2":"#A5B4FC","c3":"#1B1E4B","glow":"#A5B4FC","seed":38.66},"vip":{"c1":"#FFF1E6","c2":"#FB923C","c3":"#4A1D06","glow":"#FDBA74","seed":40.97},"store":{"c1":"#FEE2E2","c2":"#EA4335","c3":"#450A0A","glow":"#F87171","seed":43.28},"vps":{"c1":"#E0E7FF","c2":"#6366F1","c3":"#1E1B4B","glow":"#818CF8","seed":45.59},"esim":{"c1":"#E0F2FE","c2":"#0EA5E9","c3":"#082F49","glow":"#38BDF8","seed":47.9},"hk":{"c1":"#FCE7F3","c2":"#EC4899","c3":"#500724","glow":"#F472B6","seed":50.21},"card":{"c1":"#FEF3C7","c2":"#D4A017","c3":"#2E2104","glow":"#FBBF24","seed":52.52},"broker":{"c1":"#DBEAFE","c2":"#3B82F6","c3":"#0A1A45","glow":"#60A5FA","seed":54.83},"trains":{"c1":"#FFF7C2","c2":"#FACC15","c3":"#5A3A08","glow":"#FACC15","seed":57.14}};
/* </surfaces> */
// 星图上没有单独一颗的小服务：借一种表面，换成自己的颜色
var ALIAS = { img: 'tools', whisper: 'broker', vip: 'skill', vps: 'hk' };

var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
var c = navigator.connection, still = reduce || !!(c && c.saveData) || (navigator.hardwareConcurrency || 8) <= 2 || (navigator.deviceMemory || 8) <= 2;
var phone = matchMedia('(max-width: 760px)').matches, hole = id === 'monk';
var dark = function () { return H.classList.contains('dark'); };

/* ---------- 图层：放在 body 最前面，z-index -1，页面内容不用改 ---------- */
var box = D.createElement('div'), dust = D.createElement('canvas'), cv = D.createElement('canvas');
box.className = 'mk-sky'; box.setAttribute('aria-hidden', 'true'); dust.className = 'mk-sky-dust'; cv.className = 'mk-sky-body' + (hole ? ' is-hole' : '');
box.append(dust, cv); D.body.insertBefore(box, D.body.firstChild); H.classList.add('mk-sky-on');

/* 星点：一张静态画布，只在改大小、换白天黑夜时重画。白天是纸上的墨点 */
function stars() {
  var w = box.clientWidth, h = box.clientHeight, r = Math.min(devicePixelRatio || 1, 2), x = dust.getContext('2d'), s = 7, n = Math.round(w * h / 9000);
  var rnd = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
  dust.width = w * r; dust.height = h * r; x.scale(r, r);
  for (var i = 0; i < n; i++) { var m = rnd(), warm = rnd() < .3; x.globalAlpha = (dark() ? .25 + m * m * .65 : .14 + m * m * .34); x.fillStyle = dark() ? (warm ? '#FFD9A8' : '#E8E6FF') : '#3A2A1C'; x.beginPath(); x.arc(rnd() * w, rnd() * h, .45 + m * m * .85, 0, 7); x.fill(); }
}

/* ------------------------------------------------------------------ 着色器 */
var HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;\nuniform vec2 R;uniform float T,DAY;\n#define PI 3.14159265\n#define sat(x) clamp(x,0.,1.)\nconst vec3 PAPER=vec3(.913,.879,.823),INK=vec3(.030,.022,.017);\nvec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}\n' + NOISE;
var VS = '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0,1);}';
var UNI = 'uniform vec3 C1,C2,C3,GL;uniform vec4 PP;uniform mat3 RM;\n#define OC 6.\n#define OCT 6\n';
// 烤贴图：经纬图三张。颜色+高度 / 自发光+反光 / 起伏方向+云
var BAKE = UNI + '#define PC vec4(q*1e3,0.)\nlayout(location=0) out vec4 A;layout(location=1) out vec4 B;layout(location=2) out vec4 G;\n//SURF\n' +
  'void main(){vec2 u=gl_FragCoord.xy/R;float lo=(u.x*2.-1.)*PI,la=(u.y-.5)*PI;vec3 q=vec3(cos(la)*cos(lo),sin(la),cos(la)*sin(lo));\n' +
  'float h=H(q),e=PI/R.y*1.6;vec3 a=normalize(abs(q.y)<.9?cross(q,vec3(0,1,0)):cross(q,vec3(1,0,0))),b=cross(q,a);vec2 g=vec2(H(normalize(q+a*e))-h,H(normalize(q+b*e))-h)/e*BUMP;\n' +
  'vec3 al,em;float gs;S(q,h,al,em,gs);A=vec4(sqrt(sat(al/1.3)),h);B=vec4(sqrt(sat(em/2.5)),sat(gs));G=vec4(sat(g*.25+.5),C(q),1);}';
// 每帧：正交的一个球。白天是铜版画，明暗用排线
var SHOW = UNI + 'uniform vec4 PC;uniform sampler2D M0,M1,M2;uniform float EXT,LOD,RINGED,NIGHT;uniform vec3 L;uniform vec4 MO;out vec4 O;\n//SURF\n' +
  'vec2 ll(vec3 q){return vec2(atan(q.z,q.x)/(2.*PI)+.5,asin(clamp(q.y,-1.,1.))/PI+.5);}\n' +
  'vec4 ball(vec2 p,vec3 L,float R0,float px){float d=length(p),cov=sat((1.-d)/px+.5);if(cov<=0.)return vec4(0);vec3 n=vec3(p,sqrt(max(0.,1.-d*d)));n=normalize(n);float mu=n.z;vec3 q=RM*n;vec2 u=ll(q);\n' +
  'float lod=max(0.,LOD-log2(R0)+.6*log2(1./max(mu,.12)));vec4 a=textureLod(M0,u,lod),b=textureLod(M1,u,lod),g=textureLod(M2,u,lod);float cl=textureLod(M2,u+vec2(T*.0008,0),lod).b,cs=textureLod(M2,ll(normalize(q+RM*L*.03))+vec2(T*.0008,0),lod).b;\n' +
  'vec3 al=a.rgb*a.rgb*1.3,em=b.rgb*b.rgb*2.5;vec3 ta=normalize(abs(q.y)<.9?cross(q,vec3(0,1,0)):cross(q,vec3(1,0,0))),tb=cross(q,ta);vec2 k=(g.rg-.5)*4.;vec3 nb=normalize(normalize(q-ta*k.x-tb*k.y)*RM);\n' +
  'float nl0=dot(n,L),nl=dot(nb,L),sh=smoothstep(-.10,.16,nl0),lit=max(0.,nl*.93+.07)*sh;em*=mix(1.,smoothstep(.08,-.18,nl0),NIGHT);\n' +
  'if(RINGED>.5){vec3 rn=vec3(RM[0].y,RM[1].y,RM[2].y);float t=-dot(n,rn)/dot(L,rn);if(t>0.)lit*=1.-.72*RING(length(n+L*t),0.);}\n' +
  'vec3 s=al*lit*(1.-.55*cs)*vec3(1.85,1.66,1.46),hv=normalize(L+vec3(0,0,1));s+=b.a*(pow(max(0.,dot(nb,hv)),mix(30.,340.,b.a))*1.5+pow(max(0.,dot(nb,hv)),14.)*.10)*sh*vec3(1.,.86,.68);\n' +
  's=mix(s,vec3(1.,.965,.93)*(sh*(.12+.88*max(nl0,0.))*1.35*(.62+.38*cl)+.010),cl);s+=al*(vec3(.022,.018,.050)+GL*.018)+em*(1.-cl*.8);float fr=pow(1.-mu,3.4);s+=GL*fr*(.035+.95*smoothstep(-.30,.60,nl0));\n' +
  'if(DAY>.5){float sd=sat(lit*1.05+.08*mu),fq=clamp(.32/px*R0,14.,84.),l1=abs(fract((n.y+n.x*.32)*fq*.5)-.5)*2.,l2=abs(fract((n.x-n.y*.4)*fq*.5)-.5)*2.,hk=smoothstep(sd*1.15-.16,sd*1.15+.16,l1)*smoothstep(.86,.4,sd)*.88;hk=max(hk,smoothstep(sd*2.6-.1,sd*2.6+.2,l2)*smoothstep(.36,.05,sd)*.9);\n' +
  'vec3 z=mix(PAPER,al*1.15+C2*.12,.84);z=mix(z,PAPER*1.04,cl*.85);z*=.74+.36*sd;z+=em*.35;s=mix(z,INK*1.4,hk*.86);s=mix(s,INK,smoothstep(.30,.08,mu)*.75);}\n' +
  'return vec4(s*cov,cov);}\n' +
  'void main(){vec2 p=(gl_FragCoord.xy*2.-R)/R.y*EXT;float px=2.*EXT/R.y,d=length(p);vec4 acc=vec4(0),rg=vec4(0);bool front=false;\n' +
  'if(RINGED>.5){vec3 rn=vec3(RM[0].y,RM[1].y,RM[2].y);float z=-(p.x*rn.x+p.y*rn.y)/rn.z;vec3 w=vec3(p,z);float rr=length(w);vec3 q=RM*w;float al=RING(rr,atan(q.z,q.x));if(al>.002){float pb=dot(w,L),sh=pb<0.?smoothstep(.97,1.03,sqrt(max(dot(w,w)-pb*pb,0.))):1.;vec3 k=mix(C2,C1,.45+.4*sin(rr*31.));front=z>0.;rg=DAY>.5?vec4(mix(INK,k*.75,.35+.5*sh),1.)*al*.85:vec4(k*(.12+1.25*sh)*al,al*.8);}}\n' +
  'if(MO.w>0.&&MO.z>0.)acc=ball((p-MO.xy)/MO.w,L,MO.w,px/MO.w);if(front)acc+=rg*(1.-acc.a);acc+=ball(p,L,1.,px)*(1.-acc.a);if(MO.w>0.&&MO.z<=0.)acc+=ball((p-MO.xy)/MO.w,L,MO.w,px/MO.w)*(1.-acc.a);if(!front)acc+=rg*(1.-acc.a);\n' +
  'float x=d-1.;if(x>-px){float sd=smoothstep(-.55,.75,dot(p/d,normalize(L.xy)));x=max(x,0.);if(DAY<.5)acc.rgb+=GL*(exp(-x*24.)*.52*sd+exp(-x*6.)*.06*sd)*(1.-acc.a)*smoothstep(.34,.18,x);else acc+=vec4(INK,1)*smoothstep(1.7,.5,abs(d-1.)/px)*.8*(1.-acc.a);}\n' +
  'O=DAY>.5?vec4(pow(sat(acc.rgb/max(acc.a,1e-3)),vec3(1./2.2))*acc.a,acc.a):vec4(pow(aces(acc.rgb*.92),vec3(1./2.2)),acc.a);}';
/* 黑洞。算法和首页 web/assets/home/gl.js 一样（Binet 方程），不同的是光路只算一次存下来：每个像素最多穿过吸积盘两次，记下转角、半径、多普勒 */
var RAYS = 'layout(location=0) out vec4 A;layout(location=1) out vec4 B;layout(location=2) out vec4 G;uniform vec3 CAM;uniform float FOV,ROLL;\n' +
  'void main(){vec2 uv=(gl_FragCoord.xy*2.-R)/R.y;float c0=cos(ROLL),s0=sin(ROLL);uv=mat2(c0,-s0,s0,c0)*uv;vec3 f=normalize(-CAM),rt=normalize(cross(f,vec3(0,1,0))),up=cross(rt,f),d=normalize(uv.x*rt+uv.y*up+FOV*f);\n' +
  'float r0=length(CAM);vec3 e1=CAM/r0;float c=dot(d,e1);vec3 tg=d-c*e1;float s=max(length(tg),1e-4);vec3 e2=tg/s;float u0=1./r0,u=u0,du=-u*c/s,ph=0.,nx=atan(-e1.y,e2.y);if(nx<=1e-4)nx+=PI;\n' +
  'float b=1./sqrt(u0*u0/(s*s)-u0*u0*u0),e0=(b-2.598)/max(fwidth(b),1e-5),thin=smoothstep(.6,4.,abs(e0));A=B=vec4(0);int k=0;bool cap=false;\n' +
  'for(int i=0;i<160;i++){float h=min(.09,nx-ph),a0=1.5*u*u-u,u1=u+du*h+.5*a0*h*h;if(u1<=0.)break;if(u1>=1.){cap=true;break;}du+=.5*(a0+1.5*u1*u1-u1)*h;u=u1;ph+=h;\n' +
  'if(ph>=nx-1e-4){float rc=1./u;if(rc>2.5&&rc<10.5&&k<2){vec3 er=cos(ph)*e1+sin(ph)*e2,ep=cos(ph)*e2-sin(ph)*e1,p=er*rc,v=normalize(ep*rc-er*du*rc*rc);float q=1./(1.+.62*sqrt(3./rc)*dot(normalize(vec3(-p.z,0,p.x)),v));vec4 z=vec4(atan(p.z,p.x),rc,min(q*q*q,2.6),nx>PI?thin:1.);if(k==0)A=z;else B=z;k++;}nx+=PI;if(nx>2.*PI)nx=99.;}}\n' +
  'G=vec4(cap?max(1.-smoothstep(-.7,.7,e0),.5):0.,b,0,1);}';
var DISK = 'uniform sampler2D M0,M1,M2,N;out vec4 O;\n' +
  'float t2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return textureLod(N,(i+f+.5)/256.,0.).x;}\n' +
  'float t3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 g=textureLod(N,(i.xy+vec2(37.,239.)*i.z+f.xy+.5)/256.,0.).yx;return mix(g.x,g.y,f.z);}\n' +
  'float f3(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*t3(p);p=p.yzx*2.03+1.7;a*=.5;}return s;}\n' +
  'float dens(float ph,float rc,out float s){float w=2.4*pow(rc,-1.5);s=0.;for(int k=0;k<2;k++){float P=7.,x=T/P+float(k)*.5,f=fract(x),a=ph+w*(f-.5)*P*2.2+floor(x)*2.1;vec2 q=vec2(cos(a),sin(a));s+=(f3(vec3(q*2.4,rc*3.1))*.65+.35*t3(vec3(q*3.,rc*13.)))*(1.-abs(2.*f-1.));}return smoothstep(.28,.78,s)*smoothstep(2.5,3.3,rc)*smoothstep(10.5,5.,rc);}\n' +
  'void main(){ivec2 i=ivec2(gl_FragCoord.xy);vec4 a=texelFetch(M0,i,0),b=texelFetch(M1,i,0),g=texelFetch(M2,i,0);vec3 col=vec3(0);float tr=1.;\n' +
  'for(int k=0;k<2;k++){vec4 z=k==0?a:b;if(z.y<.5)break;float q,dn=dens(z.x,z.y,q)*z.w,heat=pow(clamp(3.2/z.y,0.,1.),1.5),D=z.z;\n' +
  'if(DAY<.5){vec3 c=mix(vec3(.75,.10,.015),vec3(1.,.42,.09),smoothstep(.12,.45,heat));c=mix(c,vec3(1.,.86,.66),smoothstep(.45,.95,heat));col+=tr*c*(.26+2.1*heat)*D*(.25+1.45*q)*1.25*dn;tr*=1.-dn*.86;}\n' +
  'else{float al=clamp(dn*(.42+.60*D)*(.55+q),0.,.97);col+=tr*mix(vec3(.97,.40,.07),vec3(.80,.10,.012),smoothstep(.1,.75,heat*.6+q*.5))*al;tr*=1.-al;}}\n' +
  'float al=1.-tr;if(g.x>0.){col+=DAY>.5?tr*INK*.5*g.x:vec3(0);al=1.-tr*(1.-g.x);}\n' +
  'if(DAY<.5){float x=max(0.,g.y-2.6);col+=vec3(1.,.36,.08)*.07*exp(-x*.8)*(1.-g.x);}\n' +
  'O=DAY>.5?vec4(pow(sat(col/max(al,1e-3)),vec3(1./2.2))*al,al):vec4(pow(aces(col*.95),vec3(1./2.2)),al);vec2 e=gl_FragCoord.xy/R*2.-1.;O*=smoothstep(1.,.72,length(e*vec2(1.,.92)));}';

/* ------------------------------------------------------------------ 引擎 */
var gl = null, bake, show, tx = [], fbo, noise, W = 0, Hh = 0, scale = 1, TW = 0, tiles = 0, baked = false, seen = true, raf = 0, last = 0, slow = 0, n = 0, t0 = 0, frozen = null, inited = false;
var look = LOOK[id] || {}, sid = SURF[id] ? id : ALIAS[id] || '_default', body = BODY[id] || {}, EXT = hole ? 1 : body.ring ? (sid === 'broker' ? 2.45 : 1.98) : body.moon ? 2.75 : 1.36;
if (body.moon && body.moon < .4) EXT = 2.1;
cv.style.setProperty('--ext', EXT);
var lin = function (h) { return [1, 3, 5].map(function (i) { return Math.pow(parseInt((h || '#777777').slice(i, i + 2), 16) / 255, 2.2); }); };

function prog(fs) {
  var p = gl.createProgram();
  [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, HEAD + fs.replace('//SURF', function () { return SURF[sid] || ''; })]].forEach(function (s) { var o = gl.createShader(s[0]); gl.shaderSource(o, s[1]); gl.compileShader(o); gl.attachShader(p, o); });
  gl.linkProgram(p); return p;
}
function bad(p) { if (gl.getProgramParameter(p, gl.LINK_STATUS)) return false; if (!gl.isContextLost()) console.error('monk-sky', gl.getProgramInfoLog(p), gl.getAttachedShaders(p).map(function (s) { return gl.getShaderInfoLog(s); }).join('')); return true; }
function U(p, o) { for (var k in o) { var l = gl.getUniformLocation(p, k), v = o[k]; if (!l) continue; if (typeof v === 'number') gl.uniform1f(l, v); else if (v.length === 9) gl.uniformMatrix3fv(l, false, v); else gl['uniform' + v.length + 'fv'](l, v); } }
function tex(f, w, h, flt, mip, data) {
  var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  if (data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data); else gl.texStorage2D(gl.TEXTURE_2D, mip ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, f, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : flt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, flt);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, data ? gl.REPEAT : gl.CLAMP_TO_EDGE); return t;
}
function targets(w, h, f, flt, mip) {
  tx.forEach(function (t) { gl.deleteTexture(t); }); if (fbo) gl.deleteFramebuffer(fbo);
  tx = [0, 1, 2].map(function () { return tex(f, w, h, flt, mip); }); fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  tx.forEach(function (t, i) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); }); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
}
function size() {
  var r = Math.min(devicePixelRatio || 1, phone ? 2 : 1.5) * scale, w = cv.clientWidth * r, h = cv.clientHeight * r, k = Math.min(1, 1500 / Math.max(w, h, 1)); w = Math.round(w * k); h = Math.round(h * k);
  if (!w || (w === W && h === Hh)) return; W = cv.width = w; Hh = cv.height = h; if (hole) { baked = false; targets(W, Hh, gl.RGBA16F, gl.NEAREST, false); }
}
function colors() { return { C1: lin(look.c1), C2: lin(look.c2), C3: lin(look.c3), GL: lin(look.glow || look.c2), PP: [0, 0, look.seed || 3.1, body.ring ? 1 : 0] }; }
// 贴图分 16 条烤，每帧一条，不卡主线程
function bakeStep() {
  gl.useProgram(bake); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.disable(gl.BLEND);
  if (hole) { gl.viewport(0, 0, W, Hh); U(bake, { R: [W, Hh], CAM: [0, 2.05, 21], FOV: 2.62, ROLL: -.2 }); gl.drawArrays(gl.TRIANGLES, 0, 3); return true; }
  gl.viewport(0, 0, TW, TW / 2); var N = 16, y = Math.floor(tiles * TW / 2 / N); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y, TW, Math.ceil(TW / 2 / N) + 1);
  U(bake, { R: [TW, TW / 2], T: 40 }); U(bake, colors()); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST);
  if (++tiles < N) return false; tx.forEach(function (t) { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); }); return true;
}
function draw(t) {
  var top = H.getAttribute('data-planet-at') === 'top', day = dark() ? 0 : 1;
  gl.useProgram(show); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, Hh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  tx.concat(noise ? [noise] : []).forEach(function (x, i) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); gl.uniform1i(gl.getUniformLocation(show, ['M0', 'M1', 'M2', 'N'][i]), i); });
  U(show, { R: [W, Hh], T: t, DAY: day });
  if (!hole) {
    var tl = body.tilt || [.2, -.12], sp = t * .05 * (body.spin || 1) + (look.seed || 1), cx = Math.cos(tl[0]), sx = Math.sin(tl[0]), cz = Math.cos(tl[1]), sz = Math.sin(tl[1]), cy = Math.cos(sp), sy = Math.sin(sp);
    // 世界 → 星球本地：先扶正自转轴，再自转（和 cosmos.js 一致）
    var m = function (x, y, z) { var X = x * cz + y * sz, Y = -x * sz + y * cz, Z = z, Y2 = Y * cx + Z * sx; Z = -Y * sx + Z * cx; return [X * cy - Z * sy, Y2, X * sy + Z * cy]; };
    var l = top ? [-.42, -.55, .72] : [-.66, .34, .67], a = Math.hypot(l[0], l[1], l[2]), mo = [0, 0, 0, 0], big = body.moon > .4;
    if (body.moon) { var an = big ? 2.75 + .3 * Math.sin(t * .13) : t * .12 + 2.4, dd = big ? 1.95 : 1.75; mo = [Math.cos(an) * dd, Math.sin(an) * dd * .42 - (big ? .35 : 0), Math.sin(an), body.moon]; }
    U(show, colors()); U(show, { RM: m(1, 0, 0).concat(m(0, 1, 0), m(0, 0, 1)), EXT: EXT, LOD: Math.log2(TW / (2 * Math.PI) * 2 * EXT / Hh), RINGED: body.ring ? 1 : 0, NIGHT: sid === 'esim' ? 1 : 0, L: [l[0] / a, l[1] / a, l[2] / a], MO: mo });
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
function boot() {
  gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl || (hole && !gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float'))) { gl = null; return; }
  inited = true; W = Hh = 0; tx = []; fbo = null; tiles = 0; baked = false; gl.bindVertexArray(gl.createVertexArray());
  var par = gl.getExtension('KHR_parallel_shader_compile'); bake = prog(hole ? RAYS : BAKE); show = prog(hole ? DISK : SHOW);
  if (hole) { var d = new Uint8Array(262144), s = 11, i; for (i = 0; i < 65536; i++) { s = (s * 16807) % 2147483647; d[i * 4] = s >> 8 & 255; } for (i = 0; i < 65536; i++) { var x = i & 255, y = i >> 8; d[i * 4 + 1] = d[(((y + 239) & 255) * 256 + ((x + 37) & 255)) * 4]; } noise = tex(0, 256, 256, gl.LINEAR, false, d); }
  else { TW = phone || still ? 1024 : 2048; targets(TW, TW / 2, gl.RGBA8, gl.LINEAR, true); }
  (function wait() { if (par && !(gl.getProgramParameter(bake, par.COMPLETION_STATUS_KHR) && gl.getProgramParameter(show, par.COMPLETION_STATUS_KHR))) return setTimeout(wait, 60); if (bad(bake) || bad(show)) { gl = null; return; } size(); kick(); })();
}
function tick(t) {
  raf = 0; if (!gl) return;
  if (!baked) { baked = bakeStep(); if (!baked || !W) return kick(); t0 = t; last = 0; }
  if (last && t - last < 31) return kick(); // 30 帧封顶
  if (last && n < 90) { n++; if (t - last > 60) slow++; if (n === 90 || slow > 24) { if (slow > 24) { if (scale > .6) { scale = .6; size(); n = slow = 0; } else still = true; } } }
  last = t; draw(frozen != null ? frozen : 40 + (t - t0) / 1000); box.classList.add('is-in');
  if (!still && frozen == null) kick();
}
function kick() { if (!raf && gl && seen && !D.hidden) { raf = requestAnimationFrame(tick); } }
function once() { last = 0; kick(); }

stars();
// 等页面先画出来，再碰 GPU
var start = function () { (window.requestIdleCallback || function (f) { setTimeout(f, 200); })(boot, { timeout: 900 }); };
if (D.readyState === 'complete') start(); else addEventListener('load', start);
if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { seen = e[0].isIntersecting; if (seen) once(); }).observe(box);
D.addEventListener('visibilitychange', once);
addEventListener('monk-theme', function () { stars(); once(); });
var rz; addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { stars(); if (gl) { size(); once(); } }, 160); });
cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); gl = null; }); cv.addEventListener('webglcontextrestored', boot);
// 往下滚：星球走得比页面慢，像在远处
if (!reduce) addEventListener('scroll', function () { if (seen) box.style.setProperty('--sy', (scrollY * .28).toFixed(1) + 'px'); }, { passive: true });
window.MonkSky = { freeze: function (t) { frozen = t; once(); } };
})();
