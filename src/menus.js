// 菜单和本地偏好。这里只处理展示与声音，不改动关卡中的任何数值。
import { COURSES, getCourse } from './courseBank.js?v=5.1.1';

const byId = id => document.getElementById(id);
const recordKey = 'star_legion_runner_best_v1';
const gradeKey = 'star_legion_grade_v51';
const mathKey = grade => grade === 'classic' ? 'star_legion_math_v5' : 'star_legion_math_v51_'+grade;
const paceKey = 'star_legion_math_pace_v5';
const prefKey = 'star_legion_preferences_v4';
const getSaved = key => {
  try { return JSON.parse(localStorage.getItem(key)) || {}; }
  catch { return {}; }
};
const save = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch { return false; }
};
const put = (id, value) => { byId(id).textContent = String(value); };

export function setupMenus(sound, renderer, resize, music) {
  const prefs = getSaved(prefKey);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const options = {
    sound: prefs.sound !== false,
    music: prefs.music !== false,
    musicVolume: Number.isFinite(prefs.musicVolume) ? Math.max(0,Math.min(100,prefs.musicVolume)) : 42,
    shake: prefs.shake ?? !reduced,
    motion: prefs.motion ?? reduced,
    quality: ['auto', 'high', 'lite'].includes(prefs.quality) ? prefs.quality : 'auto',
  };
  const mute = byId('btn-mute');
  const dialog = byId('menu-dialog');
  let record = getSaved(recordKey);
  const gradeDialog=byId('grade-dialog');
  const mathRecords=Object.fromEntries(Object.keys(COURSES).map(grade=>[grade,getSaved(mathKey(grade))]));
  let savedGrade=getSaved(gradeKey).grade;
  if (typeof savedGrade!=='string' || !Object.hasOwn(COURSES,savedGrade)) savedGrade=null;
  const lastGrade=()=>savedGrade ?? 'classic';
  let recordGrade=lastGrade();
  const gradeButtons=[...gradeDialog.querySelectorAll('[data-grade]')];
  function showGrade(math) {
    const label=savedGrade ? getCourse(savedGrade).label : '';
    const hint=byId('mode-grade');
    hint.textContent=label+' ▾';
    hint.hidden=!label || math;
    put('settings-grade-label',label ? '当前 · '+label : '未选学段');
    byId('btn-grade-switch').hidden=!math;
    byId('btn-grade-switch').setAttribute('aria-label','切换学段，当前'+label);
  }
  function pickGrade(commit) {
    if (gradeDialog.open) return;
    for (const button of gradeButtons) {
      const grade=button.dataset.grade;
      button.classList.toggle('is-last', grade===savedGrade);
      button.setAttribute('aria-pressed',String(grade===savedGrade));
      const record=mathRecords[grade];
      const label=button.querySelector('.grade-score');
      label.textContent=Number.isFinite(record.correct) ? `最佳 ${record.correct}/20` : '未挑战';
      button.onclick=()=>{
        if (!gradeDialog.open) return;
        getCourse(grade);
        savedGrade=grade;
        save(gradeKey,{grade});
        gradeDialog.close();
        // 从设置进入时保留底层原生对话框，取消自然返回；选定后一起收起。
        if (dialog.open) dialog.close();
        commit(grade);
      };
    }
    gradeDialog.showModal();
    gradeDialog.scrollTop=0;
  }
  byId('grade-cancel').onclick=()=>gradeDialog.close();
  gradeDialog.onclick=e=>{if(e.target===gradeDialog) gradeDialog.close();};
  let recordMode = 'normal';
  const pace = byId('math-pace');
  pace.value = getSaved(paceKey).relaxed === true ? 'relaxed' : 'standard';
  const relaxed = () => pace.value === 'relaxed';
  pace.onchange = () => save(paceKey, {relaxed:relaxed()});
  function syncOptions(persist) {
    sound.setMuted(!options.sound);
    music.setPreferences({enabled:options.music,muted:!options.sound,volume:options.musicVolume/100});
    byId('music-volume').value = options.musicVolume;
    put('music-volume-label', options.musicVolume+'%');
    renderer.setPreferences(options);
    mute.querySelector('use').setAttribute('href', options.sound ? '#i-sound' : '#i-quiet');
    mute.setAttribute('aria-pressed', String(!options.sound));
    document.documentElement.classList.toggle('reduced', options.motion);
    for (const key of ['sound','music','shake','motion']) byId('toggle-' + key).checked = options[key];
    byId('quality').value = options.quality;
    if (persist) save(prefKey, options);
  }
  function toggleSound() {
    sound.unlock();
    options.sound = !options.sound;
    syncOptions(true);
    mute.blur();
  }
  for (const key of ['sound','music','shake','motion']) {
    byId('toggle-' + key).onchange = e => {
      if (key === 'sound' || key === 'music') music.unlock();
      options[key] = e.target.checked;
      syncOptions(true);
    };
  }
  byId('music-volume').oninput = e => {
    music.unlock();
    options.musicVolume=Number(e.target.value);
    syncOptions(true);
  };
  byId('quality').onchange = e => {
    options.quality = e.target.value;
    syncOptions(true);
    resize();
  };
  mute.onclick = toggleSound;
  syncOptions(false);

  function updateRecord() {
    const hasScore = Number.isFinite(record.bestScore);
    const best = recordMode === 'math' ? mathRecords[recordGrade].bestScore : record.bestScore;
    put('best-record-text', Number.isFinite(best) ? best + ' 分' : '暂无纪录');
    for (const [grade, data] of Object.entries(mathRecords)) {
      put(grade==='classic' ? 'record-math' : 'record-'+grade, Number.isFinite(data.bestScore)
        ? `${data.bestScore} 分 · ${data.correct || 0}/20 · 通关 ${data.wins || 0} 次` : '暂无纪录');
    }
    put('record-score', hasScore ? record.bestScore : '—');
    put('record-army', record.peakArmy ?? '—');
    put('record-wins', (record.wins || 0) + ' 次');
    put('record-endless', (record.bestEndlessDist || 0) + ' m');
  }
  function selectRecord(mode, grade=lastGrade()) {
    recordGrade=grade;
    recordMode = mode;
    showGrade(mode === "math");
    updateRecord();
  }
  function registerRun(stats) {
    if (stats.math) {
      const grade=stats.math.grade ?? 'classic';
      const mathRecord=mathRecords[grade];
      const prev = mathRecord.bestScore || 0;
      mathRecords[grade] = {
        bestScore:Math.max(prev, stats.score),
        correct:Math.max(mathRecord.correct || 0, stats.math.correct),
        wins:(mathRecord.wins || 0) + Number(stats.state === 'victory'),
      };
      if (!save(mathKey(grade), mathRecords[grade])) put('record-note', '浏览器不允许本地存储，本次纪录只在当前页面保留。');
      byId('new-best').hidden = stats.score <= prev;
      updateRecord();
      return;
    }
    const prev = record.bestScore || 0;
    record = {
      bestScore: Math.max(prev, stats.score),
      bestEndlessDist: Math.max(record.bestEndlessDist || 0, stats.mode === 'endless' ? stats.distance : 0),
      peakArmy: Math.max(record.peakArmy || 0, stats.peakArmy),
      wins: (record.wins || 0) + (stats.state === 'victory' ? 1 : 0),
    };
    if (!save(recordKey, record)) put('record-note', '浏览器不允许本地存储，本次纪录只在当前页面保留。');
    updateRecord();
    byId('new-best').hidden = stats.score <= prev;
  }
  updateRecord();

  const pages = Array.from(dialog.querySelectorAll('.help-page'));
  const tabs = Array.from(dialog.querySelectorAll('[data-page]'));
  function showPage(n) {
    pages.forEach((p,i) => { p.hidden = i !== n; });
    tabs.forEach((t,i) => t.setAttribute('aria-pressed', String(i === n)));
    dialog.scrollTop = 0;
  }
  tabs.forEach((t,i) => { t.onclick = () => showPage(i); });
  const panels = [
    ['best-record-box', 'record', '最高纪录', 'trophy'],
    ['btn-how', 'help', '玩法说明', 'book'],
    ['btn-settings', 'settings', '游戏设置', 'gear'],
  ];
  panels.forEach(([id,name,title,icon]) => {
    byId(id).onclick = () => {
      panels.forEach(([,p]) => { byId('panel-' + p).hidden = p !== name; });
      byId('dialog-icon').className = 'token ' + icon;
      put('dialog-title', title);
      showPage(recordMode === 'math' && name === 'help' ? 3 : 0);
      dialog.showModal();
      dialog.scrollTop = 0;
    };
  });
  byId('btn-close').onclick = () => dialog.close();
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };

  // 装饰使用固定排列，绝不消耗赛道所用的伪随机序列。
  const stars = byId('stardust');
  for (let i=1; i<=32; i++) {
    const star = document.createElement('i');
    const px = i % 6 === 0 ? 23 : 4 + i % 10;
    star.style.cssText = 'left:' + (i*37%99) + '%;top:' + (i*73%96) + '%;width:' + px + 'px;height:' + px + 'px;animation-delay:-' + (i*.27) + 's';
    stars.append(star);
  }
  function celebrate(isVictory) {
    const overlay = byId('overlay-result');
    overlay.querySelector('.confetti-field')?.remove();
    if (!isVictory || options.motion) return;
    const colors = ['#ffbd1b','#ff6983','#82fcf7','#83fb5a','#ffffff'];
    const fragment = document.createElement('div');
    fragment.className = 'confetti-field';
    fragment.setAttribute('aria-hidden','true');
    for (let i = 0; i < 32; i++) {
      const chip = document.createElement('i');
      chip.className = 'confetti';
      chip.style.cssText = 'left:' + ((i*37)%100) + '%;--drift:' + (i*53%140-70) + 'px;background:' + colors[i%5] + ';animation-delay:-' + (i*.27%3.5) + 's;animation-duration:' + (2.5+i%7*.31) + 's';
      fragment.append(chip);
    }
    overlay.prepend(fragment);
  }
  return { toggleSound, registerRun, selectRecord, relaxed, celebrate, dialog, gradeDialog, pickGrade, lastGrade };
}
