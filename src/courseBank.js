/**
 * V5.1 学段题库。每个模板只有有限的整数参数，显示题面、复盘和验算都依据这些参数。
 * 不计算玩家输入的表达式。经典进阶保留原模块、数值范围和两条随机流。
 */
import { SeededRNG } from './rng.js?v=5.1.1';
import { generateQuestions, verifyQuestion, QUESTION_COUNT } from './mathQuestions.js?v=5.1.1';

const freeze = Object.freeze;
function course(label, seconds, stages) {
  return freeze({label, seconds:freeze(seconds), stages:freeze(stages)});
}
export const COURSES = freeze({
  primary:course('小学', [7,8,9,10], ['四则运算','括号与顺序','分数与平均数','百分数应用']),
  junior:course('初中', [7,9,10,12], ['有理数','方程与比例','根式与因式','代数应用']),
  senior:course('高中', [8,9,11,13], ['函数与二次式','指数与对数','三角函数','数列与求和']),
  college:course('大学', [8,10,12,14], ['向量与矩阵','复数与概率','导数与极限','定积分与应用']),
  classic:course('综合', [], ['四则','乘方与根','方程','综合']),
});
export function getCourse(grade) {
  if (typeof grade !== 'string' || !Object.hasOwn(COURSES,grade)) throw new RangeError('无效学段');
  return COURSES[grade];
}

// 每个范围都含两端。稀疏取值由参数下标选取，便于枚举全部合法输入。
const item = (type, topic, ranges, solve) => freeze({
  type, topic, ranges:freeze(ranges.map(pair=>freeze(pair))), solve,
});
const pair = (a,b) => `(${a}, ${b})`;
const pct = [10,20,25,50,75];
const units = [10,5,4,2,4];
const powers = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const bases = '₀₁₂₃₄₅';
const stepSum = (n,d) => n*(n-1)*d/2;

// 顺序与段位固定，每局重新生成参数、干扰项和左右位置。
const primary = [
  item('sum','加法',[[6,18],[3,9]],(a,b)=>
    [`${a} + ${b}`,a+b,`从 ${a} 向后数 ${b} 个数`]),
  item('difference','减法',[[13,29],[4,12]],(a,b)=>
    [`${a} − ${b}`,a-b,`用 ${a-b} + ${b} = ${a} 验算`]),
  item('product','乘法',[[2,9],[2,9]],(a,b)=>
    [`${a} × ${b}`,a*b,`${b} 个 ${a} 相加`]),
  item('quotient','除法',[[2,9],[2,9]],(a,b)=>
    [`${a*b} ÷ ${a}`,b,`${a} × ${b} = ${a*b}`]),
  item('missing','填空',[[3,9],[5,14]],(a,b)=>
    [`□ + ${a} = ${a+b}`,b,`用和 ${a+b} 减去 ${a}`]),

  item('order','先乘后加',[[2,9],[2,6],[2,7]],(a,b,c)=>
    [`${a} + ${b} × ${c}`,a+b*c,`先乘得 ${b*c}，再加 ${a}`]),
  item('split','先除后减',[[2,8],[5,9],[1,4]],(a,b,c)=>
    [`${a*b} ÷ ${a} − ${c}`,b-c,`先除得 ${b}，再减 ${c}`]),
  item('group','先算括号',[[3,8],[2,6],[2,5]],(a,b,c)=>
    [`(${a} + ${b}) × ${c}`,(a+b)*c,`括号里是 ${a+b}，再乘 ${c}`]),
  item('share','先算括号',[[3,8],[2,6],[2,9]],(a,b,c)=>
    [`(${a*b+c} − ${c}) ÷ ${b}`,a,`括号里是 ${a*b}，再除以 ${b}`]),
  item('twoSteps','两步计算',[[3,8],[3,8],[2,8]],(a,b,c)=>
    [`${a} × ${b} − ${c}`,a*b-c,`乘积是 ${a*b}，再减 ${c}`]),

  item('mean','平均数',[[6,16],[1,4]],(a,b)=>
    [`${a-b}、${a+b} 的平均数`,a,`把和 ${2*a} 除以 2`]),
  item('unitFraction','几分之一',[[2,9],[3,10]],(a,b)=>
    [`${a*b} 的 1/${a}`,b,`把 ${a*b} 平均分成 ${a} 份`]),
  item('fraction','分数乘法',[[3,7],[2,9]],(a,b)=>
    [`${a*b} 的 ${a-1}/${a}`,(a-1)*b,`每份是 ${b}，取 ${a-1} 份`]),
  item('whole','求总数',[[3,7],[2,9]],(a,b)=>
    [`□ 的 2/${a} 是 ${2*b}`,a*b,`2 份共 ${2*b}，把每份 ${b} 乘 ${a}`]),
  item('rest','剩余部分',[[2,8],[2,9]],(a,b)=>
    [`${a*b} 减去它的 1/${a}`,(a-1)*b,`从 ${a*b} 中减掉一份 ${b}`]),

  item('percent','百分数',[[0,4],[3,9]],(a,b)=>{
    const total = units[a]*b;
    return [`${total} 的 ${pct[a]}%`,total*pct[a]/100,`先乘 ${pct[a]}，再除以 100`];
  }),
  item('percentGap','占比填空',[[1,9],[2,8]],(a,b)=>
    [`${a*b} 占 ${10*b} 的 □%`,a*10,`分子分母同除以 ${b}，得 ${a}/10`]),
  item('price','折后价',[[5,9],[2,9]],(a,b)=>
    [`${b*10} 元打 ${a} 折\n现价几元？`,a*b,`原价乘 ${a}/10`]),
  item('increase','增长后',[[1,4],[2,7]],(a,b)=>
    [`${b*10} 增加 ${10*a}% 后`,b*(10+a),`增加了 ${a*b}，再加回原数`]),
  item('leftOver','分两步算',[[4,9],[1,3]],(a,b)=>
    [`${a*8} 的 3/4\n再减 ${b} 得多少？`,a*6-b,`先算 ${a*8} ÷ 4 × 3 = ${6*a}`]),
];

const junior = [
  item('signed','有理数',[[2,12],[2,12]],(a,b)=>
    [`−${a} + ${b}`,b-a,`等于 ${b} − ${a}`]),
  item('negSub','减负数',[[1,8],[2,9]],(a,b)=>
    [`${a} − (−${b})`,a+b,'减负数等于加它的相反数']),
  item('absolute','绝对值',[[2,12],[2,12]],(a,b)=>
    [`|−${a}| − ${b}`,a-b,`|−${a}| = ${a}`]),
  item('negMul','异号相乘',[[2,9],[2,9]],(a,b)=>
    [`(−${a}) × ${b}`,-a*b,`异号得负，绝对值是 ${a*b}`]),
  item('negPow','有理数乘方',[[2,8],[2,9]],(a,b)=>
    [`(−${a})² − ${b}`,a*a-b,`负数的平方为正，先算出 ${a*a}`]),

  item('translate','求 x',[[2,9],[1,9]],(a,b)=>
    [`x − ${a} = ${b}`,a+b,`两边都加 ${a}`]),
  item('negativeX','求 x',[[2,7],[2,8]],(a,b)=>
    [`${a}x = −${a*b}`,-b,`两边同除以 ${a}`]),
  item('proportion','比例求 x',[[2,7],[2,6],[2,5]],(a,b,c)=>
    [`x/${a*c} = ${b}/${a}`,b*c,`分母扩大 ${c} 倍，分子也扩大 ${c} 倍`]),
  item('oneStep','方程求 x',[[2,6],[2,8],[2,7]],(a,b,c)=>
    [`${a}x + ${b} = ${a*c+b}`,c,`先减 ${b}，再除以 ${a}，求出 x`]),
  item('parenX','去括号求 x',[[2,6],[2,7],[2,8]],(a,b,c)=>
    [`${a}(x − ${b}) = ${a*c}`,c+b,`先除以 ${a}，再加 ${b}，求出 x`]),

  item('sqrt','算术平方根',[[3,12]],a=>
    [`√${a*a}`,a,`取非负值，${a}² = ${a*a}`]),
  item('doubleRoot','根式相加',[[2,9],[3,9]],(a,b)=>
    [`√${a*a} + √${b*b}`,a+b,`分别开方得 ${a} 和 ${b}`]),
  item('squares','平方差',[[6,9],[2,5]],(a,b)=>
    [`${a}² − ${b}²`,(a-b)*(a+b),`用平方差公式算 ${a-b} × ${a+b}`]),
  item('factor','提公因式',[[2,8],[2,8]],(a,b)=>
    [`${a}x + ${a*b} = ${a}(x + □)\n填空使等式恒成立`,b,`把常数 ${a*b} 除以公因数 ${a}`]),
  item('factorDiff','因式分解',[[2,9]],a=>
    [`x² − ${a*a} 恒等于\n(x − ${a})(x + □)`,a,'用平方差公式，两个因式的常数项互为相反数']),

  item('line','一次函数',[[2,6],[2,8],[2,9]],(a,b,c)=>
    [`y = ${a}x − ${b}\nx = −${c}，求 y`,-a*c-b,`先算 ${a} × (−${c})，再减 ${b}`]),
  item('inverse','反比例',[[2,8],[2,8],[2,4]],(a,b,c)=>
    [`xy = ${a*b*c}\nx = ${a}，求 y`,b*c,`两边都除以 ${a}`]),
  item('bothSides','移项求 x',[[2,6],[1,5],[2,9]],(a,b,c)=>
    [`${a+b}x = ${a}x + ${b*c}`,c,`两边减 ${a}x，得 ${b}x = ${b*c}`]),
  item('solvePair','方程组',[[2,9],[1,6]],(a,b)=>
    [`x + y = ${2*a+b}\nx − y = ${b}，求 x`,a+b,`两式相加，得 2x = ${2*(a+b)}`]),
  item('radicalX','根式求 x',[[2,6],[3,9],[2,6]],(a,b,c)=>
    [`${a}x + √${b*b} = ${a*c+b}`,c,`先减去根式的值 ${b}，再除以 ${a}`]),
];

const senior = [
  item('evaluate','函数求值',[[2,7],[2,8]],(a,b)=>
    [`f(x) = x² + ${b}\n求 f(−${a})`,a*a+b,`先算 (−${a})² = ${a*a}`]),
  item('axis','对称轴',[[2,9],[1,7]],(a,b)=>
    [`y = x² − ${2*a}x + ${b}\n对称轴 x = □`,a,`按对称轴公式算 ${2*a} ÷ 2`]),
  item('minimum','二次函数',[[2,6],[1,8]],(a,b)=>
    [`y = (x − ${a})² + ${b}\n实数域的最小值`,b,`当 x = ${a} 时，平方项为 0`]),
  item('rootsSum','两根之和',[[2,6],[1,4]],(a,b)=>
    [`x² − ${2*a+b}x + ${a*(a+b)} = 0\n求两根之和`,2*a+b,`两根是 ${a} 和 ${a+b}，也可用韦达定理`]),
  item('larger','较大实根',[[1,6],[1,5]],(a,b)=>
    [`x² − ${2*a+b}x + ${a*(a+b)} = 0\n求较大根`,a+b,`因式分解为 (x − ${a})(x − ${a+b}) = 0`]),

  item('powerEq','指数求 x',[[2,4],[2,4]],(a,b)=>
    [`${a}ˣ = ${a**b}`,b,`${a}${powers[b]} = ${a**b}`]),
  item('logValue','对数',[[2,5],[2,4]],(a,b)=>
    [`log${bases[a]}(${a**b})`,b,`${a} 的 ${b} 次方等于 ${a**b}`]),
  item('ratioPow','同底相除',[[2,4],[2,5],[1,3]],(a,b,c)=>
    [`${a}${powers[b+c]} ÷ ${a}${powers[b]}`,a**c,`指数相减，得 ${a}${powers[c]}`]),
  item('logEq','对数求 x',[[2,4],[2,3],[1,3]],(a,b,c)=>
    [`log${bases[a]}(x + ${c}) = ${b}`,a**b-c,`先得 x + ${c} = ${a**b}，再减 ${c}`]),
  item('logSum','对数相加',[[2,4],[1,3],[2,4]],(a,b,c)=>
    [`log${bases[a]}(${a**b}) + log${bases[a]}(${a**c})`,b+c,`两个指数分别是 ${b} 和 ${c}`]),

  item('sin','正弦',[[2,12]],a=>
    [`${2*a} × sin 30°`,a,'sin 30° = 1/2']),
  item('cos','余弦',[[2,12]],a=>
    [`${2*a} × cos 120°`,-a,'cos 120° = −1/2']),
  item('tan','正切',[[2,9],[1,9]],(a,b)=>
    [`${a} × tan 45° + ${b}`,a+b,'tan 45° = 1']),
  item('identity','平方和',[[2,9],[1,9]],(a,b)=>
    [`${a}(sin²x + cos²x) + ${b}`,a+b,'对任意实数 x，sin²x + cos²x = 1']),
  item('trigMix','三角求值',[[2,8],[2,8]],(a,b)=>
    [`${2*a} sin 30° + ${2*b} cos 60°`,a+b,`两个三角函数值都为 1/2，算 ${a} + ${b}`]),

  item('arithmetic','等差数列',[[1,8],[2,6],[4,9]],(a,b,c)=>
    [`首项 ${a}，公差 ${b}\n第 ${c} 项是多少？`,a+(c-1)*b,`在首项上加 ${c-1} 个公差`]),
  item('geometric','等比数列',[[1,3],[2,3],[3,4]],(a,b,c)=>
    [`首项 ${a}，公比 ${b}\n第 ${c} 项是多少？`,a*b**(c-1),`把首项乘以 ${b} 的 ${c-1} 次方`]),
  item('findStep','求公差',[[1,8],[2,7],[4,8]],(a,b,c)=>
    [`等差数列首项 ${a}\n第 ${c} 项为 ${a+(c-1)*b}，求公差`,b,`用两项之差 ${(c-1)*b} 除以 ${c-1}`]),
  item('arithSum','等差求和',[[1,5],[1,4],[4,6]],(a,b,c)=>
    [`首项 ${a}，公差 ${b}\n求前 ${c} 项和`,a*c+stepSum(c,b),`末项 ${a+(c-1)*b}，首末两项相加再乘 ${c}/2`]),
  item('geoSum','等比求和',[[1,3],[2,2],[3,5]],(a,b,c)=>
    [`首项 ${a}，公比 ${b}\n求前 ${c} 项和`,a*(b**c-1)/(b-1),`公比为 2，求和为 ${a} × (2${powers[c]} − 1)`]),
];

const college = [
  item('vectorAdd','向量相加',[[2,9],[2,7],[1,8]],(a,b,c)=>
    [`${pair(a,b)} + ${pair(c,2)}\n求第一分量`,a+c,'对应分量相加，只看两个横坐标']),
  item('dot','向量点积',[[2,6],[1,5],[2,8]],(a,b,c)=>
    [`${pair(a,b)} · ${pair(c,2)}`,a*c+b*2,`对应分量相乘再相加，得 ${a*c} + ${2*b}`]),
  item('trace','矩阵的迹',[[1,9],[2,9],[1,6]],(a,b,c)=>
    [`A = [[${a}, ${c}], [2, ${b}]]\n求主对角线之和`,a+b,`取左上角 ${a} 加右下角 ${b}`]),
  item('matVec','矩阵乘法',[[2,7],[1,6],[2,8]],(a,b,c)=>
    [`A = [[${a}, ${b}], [0, 1]]\n求 A[${c}, 2]ᵀ 的首项`,a*c+2*b,`第一行与列向量做点积，得 ${a*c} + ${2*b}`]),
  item('det','行列式',[[2,7],[1,7],[2,8],[1,6]],(a,b,c,d)=>
    [`A = [[${a}, ${b}], [${c}, ${d}]]\n求行列式 det A`,a*d-b*c,`主对角线乘积减副对角线乘积，得 ${a*d} − ${b*c}`]),

  item('imag','复数虚部',[[2,9],[2,9]],(a,b)=>
    [`(${a} + ${b}i)i 的虚部`,a,`i² = −1，化简为 −${b} + ${a}i`]),
  item('modSq','复数模方',[[2,7],[2,7]],(a,b)=>
    [`|${a} + ${b}i|²`,a*a+b*b,`实部与虚部分别平方再相加，得 ${a*a} + ${b*b}`]),
  item('complexReal','乘积实部',[[2,7],[1,6],[2,8]],(a,b,c)=>
    [`(${a} + ${b}i)(${c} + 2i)\n求实部`,a*c-2*b,`i² = −1，所以取 ${a*c} − ${2*b}`]),
  item('draw','古典概率',[[1,9],[1,4]],(a,b)=>
    [`共 ${10*b} 球，其中 ${a*b} 红\n随机抽中红球的概率 □%`,a*10,`红球数除以总球数，得 ${a}/10`]),
  item('independent','独立事件',[[1,9],[1,9]],(a,b)=>
    [`独立事件 ${a*10}% 和 ${b*10}%\n同时发生的概率为 □%`,a*b,`独立事件的概率相乘，再化为百分数`]),

  item('slope','导数',[[2,9],[1,9],[1,8]],(a,b,c)=>
    [`f(x) = ${a}x + ${b}\n求 f′(${c})`,a,'一次函数的导数等于斜率']),
  item('quadraticD','求导代值',[[2,6],[2,6]],(a,b)=>
    [`f(x) = ${a}x²\n求 f′(${b})`,2*a*b,`f′(x) = ${2*a}x，再代入 ${b}`]),
  item('cubicD','多项式求导',[[1,5],[2,9]],(a,b)=>
    [`f(x) = x³ − ${b}x\n求 f′(${a})`,3*a*a-b,`f′(x) = 3x² − ${b}，代入 ${a}`]),
  item('limit','极限',[[2,9]],a=>
    [`当 x 趋于 ${a} 时\n(x² − ${a*a})/(x − ${a}) 的极限`,2*a,`约分后求 x + ${a} 的极限`]),
  item('chain','复合求导',[[2,6],[1,6],[1,6]],(a,b,c)=>
    [`f(x) = (x + ${a})² + ${b}\n求 f′(${c})`,2*(a+c),`f′(x) = 2(x + ${a})，再代入 ${c}`]),

  item('constantI','定积分',[[2,9],[2,8]],(a,b)=>
    [`∫₀${powers[b]} ${a} dx`,a*b,`矩形高 ${a}、宽 ${b}，面积为高乘宽`]),
  item('linearI','定积分',[[1,4],[2,4]],(a,b)=>
    [`∫₀${powers[b]} ${2*a}x dx`,a*b*b,`原函数可取 ${a}x²，代入上下限相减`]),
  item('mixedI','定积分',[[2,8],[1,7]],(a,b)=>
    [`∫₀² (${a}x + ${b}) dx`,2*(a+b),`分项积分，得 ${2*a} + ${2*b}`]),
  item('expect','数学期望',[[1,4],[1,4],[1,9]],(a,b,c)=>
    [`X 仅取 ${a}、${a+10*b} 两值\nP(X=${a})=${c*10}%，求 E(X)`,a+b*(10-c),`用两值分别乘 ${c*10}% 和 ${100-10*c}% 后相加`]),
  item('fundamental','变上限积分',[[2,7],[1,8],[2,8]],(a,b,c)=>
    [`F(x) = ∫₀ˣ (${a}t + ${b}) dt\n求 F′(${c})`,a*c+b,`微积分基本定理给出 F′(x) = ${a}x + ${b}`]),
];

export const TEMPLATES = freeze({
  primary:freeze(primary), junior:freeze(junior),
  senior:freeze(senior), college:freeze(college),
});

function template(grade, number) {
  getCourse(grade);
  if (grade === 'classic' || !Number.isInteger(number) || number<1 || number>QUESTION_COUNT)
    throw new RangeError('学段题号无效');
  return TEMPLATES[grade][number-1];
}
function validValue(n) {
  return Number.isSafeInteger(n) && n>=-99 && n<=99 && !Object.is(n,-0);
}
export function solveCourseProblem(grade, number, problem) {
  const rule = template(grade, number);
  if (problem?.type !== rule.type || !Array.isArray(problem.args) ||
      problem.args.length !== rule.ranges.length ||
      !rule.ranges.every(([lo,hi],i)=>{
        const n=problem.args[i];
        return Number.isSafeInteger(n) && n>=lo && n<=hi && !Object.is(n,-0);
      })) throw new RangeError('题型或参数不符合学段范围');
  const [text, answer, hint] = rule.solve(...problem.args);
  if (!validValue(answer)) throw new RangeError('答案超出题板范围');
  return {text, answer, hint, topic:rule.topic, solution:`正解 ${answer}\n${hint}`};
}

export function checkQuestion(q) {
  try {
    if (!Object.hasOwn(q,'grade')) return verifyQuestion(q);
    const proof = solveCourseProblem(q.grade,q.number,q.problem);
    if (q.tier !== Math.ceil(q.number/5) || !Object.keys(proof).every(k=>q[k]===proof[k])) return false;
    const choices=q.options;
    return Array.isArray(choices) && choices.length===2 &&
      validValue(choices[0]) && validValue(choices[1]) && choices[0]!==choices[1] &&
      choices.filter(n=>n===proof.answer).length===1 &&
      (q.grade!=='primary' || choices.every(n=>n>0));
  } catch {
    return false;
  }
}

// 避免纯正负号提示和过远的无效选项。百分比的选项也保持在 0～99 之间。
function distractor(grade, type, answer, rng) {
  const tens = type==='percentGap' || type==='draw';
  const gaps = tens ? [10,20] : Math.abs(answer)<10 ? [1,2] : [1,2,3,4,5];
  const floor = grade==='primary' || ['draw','independent'].includes(type) ? 1 : -99;
  const candidates = gaps.flatMap(g=>[answer-g,answer+g])
    .filter(n=>validValue(n) && n>=floor && (answer>=0 ? n>=0 : n<0));
  return rng.pick(candidates);
}
export function makeQuestions(seed, grade='classic') {
  getCourse(grade);
  if (grade==='classic') return generateQuestions(seed);
  const rng = new SeededRNG('math/questions/'+grade+'/'+seed);
  const lanes = new SeededRNG('math/lanes/'+grade+'/'+seed);
  let prior=-1, run=0;
  return freeze(TEMPLATES[grade].map(({type,ranges},i)=>{
    const number=i+1;
    const problem=freeze({type,args:freeze(ranges.map(([a,b])=>rng.int(a,b)))});
    const proof=solveCourseProblem(grade,number,problem);
    const other=distractor(grade,type,proof.answer,rng);
    const lane=run>=3 ? 1-prior : lanes.int(0,1);
    run=lane===prior ? run+1 : 1;
    prior=lane;
    const options=freeze(lane===0 ? [proof.answer,other] : [other,proof.answer]);
    const question=freeze({grade,number,tier:Math.ceil(number/5),problem,...proof,options});
    if (!checkQuestion(question)) throw new Error('学段题目或选项校验失败');
    return question;
  }));
}
