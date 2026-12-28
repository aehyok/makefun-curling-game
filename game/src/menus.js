// Native controls provide keyboard focus and accessible state; all rink art remains on canvas.
import { TEAMS } from './config.js';
export function createMenus(dispatch) {
  const menu = document.getElementById('menu'), panel = document.getElementById('delivery-panel');
  let menuKey = '';
  document.getElementById('stage').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    // Pointer clicks must not leave Enter/Space trapped on the last native button.
    // Keyboard activation (detail === 0) retains visible focus for accessible navigation.
    if (event.detail > 0) button.blur();
    if (button.dataset.action) dispatch(button.dataset.action, button.dataset.value);
  });
  document.getElementById('weight').addEventListener('input', e => dispatch('weight', Number(e.target.value)));
  const set = (id, value) => { const el = document.getElementById(id); if (el.textContent !== value) el.textContent = value; };
  function update(app) {
    const m = app.match, ai = m.mode === 'solo' && m.current === 1, rolling = m.phase === 'rolling';
    const review = ['end', 'finished'].includes(m.phase);
    const locked = app.screen !== 'game' || m.phase !== 'aim' || ai;
    const t = TEAMS[m.current];
    set('turn-label', review ? 'DISTANCES CONFIRMED' : app.screen === 'start' ? 'NIGHT SHEET PREVIEW' : rolling ? (app.sweeping ? 'BRUSHING THE PEBBLE' : 'STONE ON THE ICE') : ai && app.screen === 'game' ? 'THE CLUB SKIP IS THINKING' : 'YOUR DELIVERY');
    set('team-label', review ? m.phase === 'finished' ? 'Match complete' : `End ${m.end} complete` : t.name);
    document.getElementById('team-label').style.color = t.light;
    set('stone-label', review ? '16 STONES DELIVERED · REVIEW THE HOUSE' : `${rolling ? 'Stone' : 'Next stone'} ${Math.min(8, m.used[m.current] + (rolling ? 0 : 1))} of 8 · ${m.hammer === m.current ? 'Hammer' : 'First stones'}`);
    document.getElementById('aim-controls').hidden = rolling || review;
    document.getElementById('rolling-controls').hidden = !rolling;
    document.getElementById('review-controls').hidden = !review;
    set('weight-value', app.aim.weight.toFixed(1) + ' m');
    document.getElementById('weight').value = String(app.aim.weight);
    document.getElementById('weight').disabled = locked;
    set('spin', app.aim.spin === 1 ? '↻ In-turn (CW)' : '↺ Out-turn (CCW)');
    for (const el of panel.querySelectorAll('button')) el.disabled = locked;
    const sweep = document.getElementById('sweep');
    sweep.disabled = app.screen !== 'game' || !rolling || ai;
    sweep.setAttribute('aria-pressed', String(app.sweeping));
    set('brush-state', app.sweeping ? 'BRUSHING · MORE CARRY / LESS CURL' : ai ? 'The Herons’ skip brushes when needed.' : 'Press and hold the button, Space, or the ice.');
    const deliver = document.getElementById('deliver');
    deliver.textContent = rolling ? app.sweeping ? 'Brushing the pebble…' : 'Hold Space to brush' : ai ? 'Skip is choosing a shot…' : 'Deliver stone     ↵';
    set('feedback', review ? `This end’s hammer: ${TEAMS[m.hammer].name}. Stone distances are measured from the button.` : app.thinking ? 'Comparing draws, guards, freezes and takeouts…' : m.message);
    panel.classList.toggle('sweeping', app.sweeping);
    set('speed', `Pace ${app.speed === 5 ? '1' : app.speed === 8 ? '1.6' : '2.4'}×`);
    set('mute', app.muted ? 'Sound off' : 'Sound on');
    document.getElementById('mute').setAttribute('aria-pressed', String(app.muted));
    document.getElementById('measure').setAttribute('aria-pressed', String(app.measure));
    document.getElementById('measure').classList.toggle('selected', app.measure);
    set('pause', app.screen === 'pause' ? 'Resume ▷' : 'Pause Ⅱ');
    const type = app.screen !== 'game' ? app.screen : ['end', 'finished'].includes(m.phase) ? m.phase : '';
    const key = `${type}:${app.settings.mode}:${app.settings.ends}:${m.history.length}:${m.phase}`;
    if (key === menuKey) return;
    menuKey = key;
    menu.hidden = !type; menu.className = `menu ${type}`;
    if (!type) { menu.innerHTML = ''; return; }
    if (type === 'start') {
      menu.innerHTML = `<div class="eyebrow">WELCOME TO THE NIGHT SHEET</div><h1>The lanterns are lit.</h1>
        <p class="intro">Pick your crew. Read the pebble. Leave one on the button.</p>
        <span class="row-label">YOUR OPPONENT</span><div class="row">
        <button data-action="mode" data-value="solo" class="${app.settings.mode === 'solo' ? 'selected' : ''}">Solo vs. the club skip</button>
        <button data-action="mode" data-value="local" class="${app.settings.mode === 'local' ? 'selected' : ''}">Two players · hot-seat</button></div>
        <span class="row-label">MATCH LENGTH</span><div class="row">${[4, 6, 8].map(n => `<button data-action="ends" data-value="${n}" class="${app.settings.ends === n ? 'selected' : ''}">${n} ends</button>`).join('')}</div>
        <div class="row start-row"><button class="primary" data-action="start">Step onto the ice  ↵</button><button data-action="help">How to play</button></div>
        <p class="fine">${app.settings.mode === 'solo' ? 'You lead the Ember Foxes. The first hammer is yours.' : 'Share the keyboard and mouse. Foxes start with hammer.'}</p>`;
    } else if (type === 'pause') {
      menu.innerHTML = `<div class="eyebrow">A MOMENT BY THE FIRE</div><h1>The ice can wait.</h1><p class="intro">Match paused. Every stone is right where you left it.</p>
        <div class="row"><button class="primary" data-action="resume">Back to the sheet ↵</button><button data-action="help">Rules & controls</button></div><button data-action="home">End match / setup</button>`;
    } else if (type === 'help') {
      menu.classList.add('help');
      menu.innerHTML = `<div class="eyebrow">THE CLUB HANDBOOK</div><h1>A good line goes a long way.</h1><div class="rules-grid">
        <p><strong>01 / AIM & WEIGHT</strong>Click to aim and set draw weight. A/D: fine line. W/S or wheel: weight. 1 guard, 2 draw, 3 takeout.</p>
        <p><strong>02 / RELEASE & BRUSH</strong>Enter delivers. Hold Space, ice, or Sweep to brush. Q/E: spin. R / right-click: toggle spin.</p>
        <p><strong>03 / SIXTEEN STONES</strong>Eight each, alternating. Closest team scores for each stone nearer than the opponent’s best. Biting counts.</p>
        <p><strong>04 / FIVE-ROCK GUARDS</strong>First five throws: no opponent guard removal. A foul restores all earlier stones and removes your shot.</p>
        <p><strong>05 / KEEP IT IN PLAY</strong>Fully cross the hog unless you make contact. Touch a side board or fully pass the back line: out.</p>
        <p><strong>06 / HAMMER & EXTRAS</strong>Hammer throws last. Scorer loses it; blank retains it. Scoring without it is a steal. Ties need extra ends.</p>
        </div><div class="row start-row"><button class="primary" data-action="close-help">Back to the ice ↵</button></div>`;
    } else {
      menu.classList.add('summary');
      const s = m.summary, finished = type === 'finished';
      const last = m.history.at(-1);
      const winner = m.totals[0] > m.totals[1] ? 0 : 1;
      const heading = finished ? `${TEAMS[winner].short} win the night.` : s.team === null ? 'A blank on the board.' : `${s.points} for the ${TEAMS[s.team].short.toLowerCase()}.`;
      const steal = s.team !== null && s.team !== last.hammer;
      menu.innerHTML = `<div class="eyebrow">${finished ? 'MATCH COMPLETE' : `END ${m.end} · ${steal ? 'A STEAL' : s.points ? 'SCORE CONFIRMED' : 'BLANK END'}`}</div><h1 class="summary-title">${heading}</h1>
        ${finished ? `<p class="final-score">FINAL SCORE ${m.totals[0]} — ${m.totals[1]}</p>` : ''}
        <div class="hammer-pair"><div>THIS END’S HAMMER <strong>${TEAMS[last.hammer].name}</strong></div><div>${finished ? 'NEXT MATCH / FIRST HAMMER' : 'NEXT END’S HAMMER'} <strong>${TEAMS[finished ? 0 : last.nextHammer].name}</strong></div></div>
        <div class="distance-heading">DISTANCE TO BUTTON <span>GOLD = SCORING</span></div>
        <div class="distance-grid">${s.ranked.map(stone => `<div class="distance-row"><span><i style="background:${TEAMS[stone.team].color}"></i>${TEAMS[stone.team].short} #${stone.number}</span><span class="${s.scoring.includes(stone.id) ? 'scoring' : ''}">${stone.distance.toFixed(2)} m</span></div>`).join('')}</div>
        ${!s.ranked.length ? '<p class="intro">No stones biting the house. Hammer is retained.</p>' : ''}
        <button class="primary" data-action="${finished ? 'rematch' : 'next'}">${finished ? 'Play the rematch' : 'Sweep a fresh end'} ↵</button>`;
    }
  }
  return { update };
}
