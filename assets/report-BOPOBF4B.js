import{A as e,B as t,w as n}from"./main-DUeoFhiu.js";import{Ot as r,S as i,_t as a,ct as o,dt as s,ft as c,g as l,h as u}from"./crypto-DiKCf3UD.js";import{r as d}from"./stats-CF-kE6Dp.js";import{a as f,h as p,o as m}from"./assessment-UEthIxIS.js";import{o as h}from"./charts-D3wYN-bk.js";import{n as g,t as _}from"./plan-BCdqY6_5.js";var v=[[28,`4 седмице`],[91,`3 мјесеца`],[182,`6 мјесеци`],[365,`12 мјесеци`]],y={days:91,comment:{}};async function b(x,[S]){let C=await e.getClient(S);if(!C){x.innerHTML=`<div class="wrap"><p class="empty card">Клијент није пронађен.</p></div>`;return}let w=r(),T=o(w,-(y.days-1)),[E,D,O,k,A,j]=await Promise.all([e.listSessions({clientId:S}),e.listSets({clientId:S}),e.exerciseMap(),e.listFindings({clientId:S}),e.listGoals({clientId:S}),_(C)]),M=d(E,D,O,T,w),N=m(E,T,w,w),P=l(k,{goal:C.goal}).filter(e=>e.cur.date>=T||e.prev&&e.prev.date>=T),F=u(P,e=>a(e)),I=new Map(E.map(e=>[e.id,e])),L=p(D,I).filter(e=>e.best1rmDate&&e.best1rmDate>=T&&O.get(e.exerciseId)?.type===`load`),R=i(k),z=[`tezina`,`mast`,`struk`].filter(e=>(R.get(e)||[]).length>1),B=f(C.birthDate,w);x.innerHTML=`<div class="wrap report">
    <div class="noprint card pad stack">
      <a href="#/klijent/${C.id}" class="muted" style="text-decoration:none">← ${s(n(C))}</a>
      <div class="row between"><div class="seg">${v.map(([e,t])=>`<button data-d="${e}" class="${y.days===e?`on`:``}">${t}</button>`).join(``)}</div>
        <button class="btn primary big" id="print">Сачувај као PDF / Штампај</button></div>
      <div class="field"><label for="cm">Коментар тренера (иде у извјештај)</label><textarea id="cm" class="inp" rows="3" placeholder="нпр. Одличан напредак у снази; сљедећи циљ…">${s(y.comment[C.id]||``)}</textarea></div>
      <p class="small muted">На Android-у: <b>Штампај → изаберите „Сачувај као PDF“</b>. На рачунару: изаберите штампач „Сачувај као PDF“ / „Microsoft Print to PDF“. Затим PDF пошаљите клијенту (Viber, WhatsApp, е-пошта).</p>
    </div>

    <article class="paper">
      <header class="row between"><div><div class="eyebrow">Извјештај о напретку</div><h1>${s(n(C))}</h1>
        <div class="muted">${c(T)} – ${c(w)}${C.goal?` · циљ: `+s(C.goal):``}${B===null?``:` · `+B+` год.`}</div></div>
        <div class="muted small" style="text-align:right">Тренер<br>${c(w)}</div></header>

      <h2>Тренинзи</h2>
      <div class="cmp">
        <div class="c"><div class="lbl">Одржано</div><div class="v">${M.completed}</div><div class="small muted">${N.pct===null?``:Math.round(N.pct*100)+` % присуство`}</div></div>
        <div class="c"><div class="lbl">Низ седмица</div><div class="v">${N.streak}</div><div class="small muted">без пропуста</div></div>
        <div class="c"><div class="lbl">Расположење</div><div class="v">${M.moodAvg===null?`—`:a(M.moodAvg,1)}</div><div class="small muted">просјек 1–5</div></div>
        <div class="c"><div class="lbl">Сан</div><div class="v">${M.sleepAvg===null?`—`:a(M.sleepAvg,1)+` h`}</div><div class="small muted">просјек</div></div>
      </div>

      ${P.length?`<h2>Мјерења</h2><table class="tbl"><thead><tr><th>Параметар</th><th class="r">Прије</th><th class="r">Сада</th><th class="r">Промјена</th></tr></thead><tbody>
        ${P.map(e=>`<tr><td>${s(e.name)} <span class="small muted">${s(e.unit)}</span></td><td class="r num">${e.prev?a(e.prev.value,1)+`<br><span class="small muted">${c(e.prev.date)}</span>`:`—`}</td><td class="r num">${a(e.cur.value,1)}<br><span class="small muted">${c(e.cur.date)}</span></td>
          <td class="r num ${e.verdict===`better`?`up`:e.verdict===`worse`?`down`:`same`}">${e.delta===null?`—`:(e.delta>0?`+`:``)+a(e.delta,1)} ${e.verdict===`better`?`▲`:e.verdict===`worse`?`▼`:``}</td></tr>`).join(``)}</tbody></table>`:``}
      ${z.length?`<div class="grid2">${z.map(e=>`<div><div class="lbl">${s(R.get(e)[0].name)}</div>${h([{name:R.get(e)[0].name,points:R.get(e).map(e=>({x:e.date,y:e.value}))}],{height:170})}</div>`).join(``)}</div>`:``}

      ${L.length?`<h2>Нови рекорди у периоду</h2><table class="tbl"><thead><tr><th>Вјежба</th><th class="r">Процијењени 1RM</th><th class="r">Најтежа серија</th><th>Датум</th></tr></thead><tbody>
        ${L.map(e=>`<tr><td>${s(O.get(e.exerciseId)?.name||`?`)}</td><td class="r num"><b>${a(e.best1rm,1)} kg</b></td><td class="r num">${a(e.bestKg)} kg × ${e.bestKgReps}</td><td class="num">${c(e.best1rmDate)}</td></tr>`).join(``)}</tbody></table>`:``}

      ${A.length?`<h2>Циљеви</h2><div class="stack">${A.map(e=>{let n=g(e,j),r=t(e,n,w),i=r.pct===null?null:Math.max(0,Math.min(1,r.pct));return`<div><div class="row between"><b>${s(e.title)}</b><span class="small">${r.reached?`остварено ✓`:i===null?``:Math.round(i*100)+` %`}${e.deadline?` · рок `+c(e.deadline):``}</span></div>
          ${i===null?``:`<div class="bar"><div style="width:${(i*100).toFixed(1)}%"></div></div>`}</div>`}).join(``)}</div>`:``}

      ${F.improved.length||F.toWork.length?`<div class="grid2">
        <div><h2>Шта се поправило</h2>${F.improved.length?`<ul class="find">${F.improved.map(e=>`<li>${s(e)}</li>`).join(``)}</ul>`:`<p class="muted small">—</p>`}</div>
        <div><h2>На чему радимо</h2>${F.toWork.length?`<ul class="find">${F.toWork.map(e=>`<li>${s(e)}</li>`).join(``)}</ul>`:`<p class="muted small">—</p>`}</div></div>`:``}

      <div id="cmout">${y.comment[C.id]?`<h2>Коментар тренера</h2><p>${s(y.comment[C.id]).replace(/\n/g,`<br>`)}</p>`:``}</div>
      <p class="small muted" style="margin-top:18px">Процјене (% масти, 1RM) су израчунате по стандардним формулама и служе за праћење напретка. Извјештај није медицински налаз.</p>
    </article></div>`,x.querySelectorAll(`[data-d]`).forEach(e=>e.onclick=()=>{y.days=Number(e.dataset.d),b(x,[S])});let V=x.querySelector(`#cm`);V.oninput=()=>{y.comment[C.id]=V.value,x.querySelector(`#cmout`).innerHTML=V.value.trim()?`<h2>Коментар тренера</h2><p>${s(V.value).replace(/\n/g,`<br>`)}</p>`:``},x.querySelector(`#print`).onclick=()=>{let e=document.title;document.title=`Izvjestaj ${C.firstName} ${C.lastName} ${w}`,window.print(),setTimeout(()=>{document.title=e},1e3)}}export{b as render};