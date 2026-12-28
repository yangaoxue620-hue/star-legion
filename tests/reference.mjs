// 第二套解答只从显示给玩家的题面提取数值，不读取出题器的参数、答案或提示。
// 把上下标作为单独的数处理。符号及单位由各模板对应的运算确定。
import assert from 'node:assert/strict';
const supers='⁰¹²³⁴⁵⁶⁷⁸⁹', subs='₀₁₂₃₄₅';
const digits=s=>s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/gu,x=>' '+supers.indexOf(x)+' ')
  .replace(/[₀₁₂₃₄₅]/gu,x=>' '+subs.indexOf(x)+' ').match(/[0-9]+/g).map(Number);
const rad=deg=>deg*Math.PI/180;
const integers=Array.from({length:199},(_,i)=>i-99);
function only(predicate) {
  const hits=integers.filter(predicate);
  assert.equal(hits.length,1,JSON.stringify(hits));
  return hits[0];
}
const logarithm=(base,n)=>only(k=>base**k===n);
function sequence(a,b,c,geometric) {
  let n=a, sum=a;
  for(let i=1;i<c;i++) {n=geometric?n*b:n+b;sum+=n;}
  return {n,sum};
}
// 三次以下多项式用两种步长的中心差分消掉三次误差。积分用辛普森公式。
const derivative=(f,x)=>(8*(f(x+1)-f(x-1))-(f(x+2)-f(x-2)))/12;
const area=(f,lo,hi)=>(hi-lo)*(f(lo)+4*f((lo+hi)/2)+f(hi))/6;
function compute(type,[a,b,c,d,e,f]) {
  switch(type) {
    case 'add': case 'sum': case 'negSub': case 'translate': return a+b;
    case 'subtract': case 'difference': case 'absolute': return a-b;
    case 'multiply': case 'product': return a*b;
    case 'divide': case 'quotient': return only(n=>n*b===a);
    case 'shift': case 'missing': case 'signed': return b-a;
    case 'priority': case 'order': return a+b*c;
    case 'split': return only(n=>(n+c)*b===a);
    case 'brackets': case 'group': return a*c+b*c;
    case 'share': return only(n=>n*c+b===a);
    case 'twoSteps': return a*b-c;
    case 'mean': return only(n=>2*n===a+b);
    case 'unitFraction': case 'fraction':return only(n=>n*c===a*b);
    case 'whole': return only(n=>n*a===b*c);
    case 'rest': return only(n=>(a-n)*c===a*b);
    case 'percent':return only(n=>100*n===a*b);
    case 'percentGap':return only(n=>b*n===100*a);
    case 'price':return only(n=>10*n===a*b);
    case 'increase':return only(n=>100*(n-a)===a*b);
    case 'leftOver':return only(n=>(n+d)*c===a*b);
    case 'negMul':return -(a*b);
    case 'negPow':return (-a)**b-c;
    case 'negativeX': return only(n=>n*a===-b);
    case 'proportion':return only(n=>n*c===a*b);
    case 'linear':case 'oneStep':return only(n=>a*n+b===c);
    case 'parenX':return only(n=>a*(n-b)===c);
    case 'root':case 'sqrt':return only(n=>n>=0&&n*n===a);
    case 'doubleRoot':return Math.sqrt(a)+Math.sqrt(b);
    case 'squares':return a**b-c**d;
    case 'factor':return only(n=>[0,1,-1,7].every(x=>a*x+b===c*(x+n)));
    case 'factorDiff':return only(n=>[0,1,-1,7].every(x=>x**a-b===(x-c)*(x+n)));
    case 'line':return a*(-c)-b;
    case 'inverse':return only(n=>n*b===a);
    case 'bothSides':return only(n=>a*n===b*n+c);
    case 'solvePair':return only(n=>n-(a-n)===b);
    case 'radicalX':return only(n=>a*n+Math.sqrt(b)===c);
    case 'evaluate':return (-c)**a+b;
    case 'axis':return only(n=>(n-1)**a-b*(n-1)+c===(n+1)**a-b*(n+1)+c);
    case 'minimum':return Math.min(...integers.map(x=>(x-a)**b+c));
    case 'rootsSum':case 'larger':{
      const roots=integers.filter(n=>n**a-b*n+c===d);
      assert.equal(roots.length,2);
      return type==='rootsSum'?roots[0]+roots[1]:Math.max(...roots);
    }
    case 'powerEq': case 'logValue':case 'log': return logarithm(a,b);
    case 'ratioPow': return a**b/c**d;
    case 'logEq': return only(n=>n+b>0&&a**c===n+b);
    case 'logSum': return logarithm(a,b)+logarithm(c,d);
    case 'sin':return a*Math.sin(rad(b));
    case 'cos':return a*Math.cos(rad(b));
    case 'tan':return a*Math.tan(rad(b))+c;
    case 'identity':return a*(Math.sin(.47)**b+Math.cos(.47)**c)+d;
    case 'trigMix':return a*Math.sin(rad(b))+c*Math.cos(rad(d));
    case 'arithmetic':return sequence(a,b,c,false).n;
    case 'geometric':return sequence(a,b,c,true).n;
    case 'findStep':return only(n=>sequence(a,n,b,false).n===c);
    case 'arithSum':return sequence(a,b,c,false).sum;
    case 'geoSum':return sequence(a,b,c,true).sum;
    case 'vectorAdd':return a+c;
    case 'dot': return [a,b].reduce((v,x,i)=>v+x*[c,d][i],0);
    case 'trace':return a+d;
    case 'matVec':return [[a,b],[c,d]].map(r=>r[0]*e+r[1]*f)[0];
    case 'det':return a*d-c*b;
    case 'imag':return a*1+b*0;
    case 'modSq':return Math.hypot(a,b)**c;
    case 'complexReal':return a*c-d*b;
    case 'draw':return only(n=>n*a===b*100);
    case 'independent':return only(n=>n*100===a*b);
    case 'slope':return derivative(x=>a*x+b,c);
    case 'quadraticD':return derivative(x=>a*x**b,c);
    case 'cubicD':return derivative(x=>x**a-b*x,c);
    case 'limit':
      assert.equal(a,d); assert.equal(a**b,c);
      return derivative(x=>x**b-c,a);
    case 'chain':return derivative(x=>(x+a)**b+c,d);
    case 'constantI':return area(()=>c,a,b);
    case 'linearI':return area(x=>c*x,a,b);
    case 'mixedI':return area(x=>c*x+d,a,b);
    case 'expect':
      assert.equal(a,c);return (a*d+b*(100-d))/100;
    case 'fundamental':return derivative(x=>area(t=>b*t+c,a,x),d);
    case 'square':case 'cube':return a**b;
    case 'timesRoot':return a*Math.sqrt(b);
    case 'timesPower':return a*(b**c-d);
    case 'scale':return only(n=>a*n===b);
    case 'grouped':return only(n=>a*(n+b)===c);
    case 'rootPlus':return Math.sqrt(a)+b**c;
    case 'linearMinus':return only(n=>a*n-b===c);
    case 'logPlus':return logarithm(a,b)+c;
    case 'powerRoot':return a*(b**c-Math.sqrt(d));
    default:throw Error('No independent check for '+type);
  }
}
export function solvePrinted(type,text) {
  const result=compute(type,digits(text));
  assert.ok(Number.isFinite(result)&&Math.abs(Math.round(result)-result)<1e-8,text+' -> '+result);
  return Math.round(result)||0;
}
