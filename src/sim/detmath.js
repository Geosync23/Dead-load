// The same numbers on every device. Basic arithmetic and sqrt are exact by standard, the rest of Math is up to the engine,
// and a replay is only as good as its last bit. Loaded before anything else in the simulation.
const M=Math,PI2=1.5707963267948966,P1=1.57079632673412561417e+00,P1T=6.07710050650619224932e-11;
const ks=x=>{const z=x*x;return x+x*z*(-1.66666666666666324348e-01+z*(8.33333333332248946124e-03+z*(-1.98412698298579493134e-04+z*(2.75573137070700676789e-06+z*(-2.50507602534068634195e-08+z*1.58969099521155010221e-10)))));};
const kc=x=>{const z=x*x;return 1-.5*z+z*z*(4.16666666666666019037e-02+z*(-1.38888888888741095749e-03+z*(2.48015872894767294178e-05+z*(-2.75573143513906633035e-07+z*(2.08757232129817482790e-09+z*-1.13596475577881948265e-11)))));};
const red=x=>{const n=M.round(x/PI2);return[(x-n*P1)-n*P1T,((n%4)+4)%4];};
const sin=x=>{const[r,q]=red(x);return q===0?ks(r):q===1?kc(r):q===2?-ks(r):-kc(r);},cos=x=>{const[r,q]=red(x);return q===0?kc(r):q===1?-ks(r):q===2?-kc(r):ks(r);};
const f=new Float64Array(1),u=new Uint32Array(f.buffer),LN2=.6931471805599453;
const exp=x=>{if(x<-740)return 0;if(x>709)return Infinity;const n=M.round(x/LN2),r=x-n*6.93147180369123816490e-01-n*1.90821492927058770002e-10;let s=1,t=1;for(let i=1;i<14;i++){t*=r/i;s+=t;}if(n<-1020){f[0]=0;u[1]=(n+60+1023)<<20;return s*f[0]*8.673617379884035e-19;}f[0]=0;u[1]=(n+1023)<<20;return s*f[0];};
const log=x=>{if(!(x>0))return x===0?-Infinity:NaN;let e=0;if(x<2.3e-308){x*=18014398509481984;e=-54;}f[0]=x;e+=(u[1]>>>20)-1023;u[1]=(u[1]&0xfffff)|0x3ff00000;let m=f[0];if(m>1.4142135623730951){m/=2;e++;}const s=(m-1)/(m+1),z=s*s;let t=s,r=0;for(let i=1;i<24;i+=2){r+=t/i;t*=z;}return 2*r+e*LN2;};
const pow=(x,y)=>{if(y===0)return 1;if(x===0)return y>0?0:Infinity;if(y===M.floor(y)&&y<65&&y>-65){let n=y<0?-y:y,b=x,r=1;while(n){if(n&1)r*=b;b*=b;n>>=1;}return y<0?1/r:r;}return x<0?NaN:exp(y*log(x));};
const cbrt=x=>{if(x===0||x!==x)return x;const a=x<0?-x:x;let t=exp(log(a)/3);t-=(t*t*t-a)/(3*t*t);return x<0?-t:t;};
const at=x=>{let k=0;if(x>2.414213562373095){k=PI2;x=-1/x;}else if(x>.4142135623730951){k=PI2/2;x=(x-1)/(x+1);}const z=x*x;let s=0;for(let i=43;i>0;i-=2)s=1/i-z*s;return k+x*s;};
const atan2=(y,x)=>{if(x===0&&y===0)return 0;const a=x===0?PI2:at(M.abs(y/x)),r=x<0?3.141592653589793-a:a;return y<0?-r:r;};
const hypot=(a=0,b=0,c=0,...d)=>{let s=a*a+b*b+c*c;for(let i=0;i<d.length;i++)s+=d[i]*d[i];return M.sqrt(s);};
export const native={sin:M.sin,cos:M.cos,exp:M.exp,pow:M.pow,cbrt:M.cbrt,atan2:M.atan2,hypot:M.hypot,log:M.log};
export const exact={sin,cos,exp,pow,cbrt,atan2,hypot,log};
Object.assign(Math,exact);
