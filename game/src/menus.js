// Native controls provide keyboard focus and accessible state; all rink art remains on canvas.
import { TEAMS } from './config.js';
import { scoreLabel } from './tactical-forecast.js';
import { carryLabel } from './shot-telemetry.js';
import { DRILLS } from './tactical-drills.js';
import { ICE_SHEETS, getIceSheet } from './ice-sheets.js';
import { RIVAL_SKIPS, getRivalSkip } from './rival-skips.js';
import { summarizeTeamStats } from './match-stats.js';
import { BONSPIEL_ROUNDS, getBonspielRound } from './bonspiel.js';
const starLabel = n => '★'.repeat(n) + '☆'.repeat(3 - n);
export function broadcastStats(stats) {
  const pct = n => n === null ? '—' : `${n}%`;
  return `<section class="broadcast-stats" aria-label="Match shooting statistics"><div class="stats-heading">Shooting % <span>MATCH ANALYTICS</span></div><div class="stats-teams">${[0, 1].map(team => {
    const t = summarizeTeamStats(stats, team);
    return `<div class="stats-team ${team === 0 ? 'foxes' : 'herons'}"><div><span>${team === 0 ? 'Foxes' : 'Herons'}</span><strong>${pct(t.shootingPct)}</strong></div><small>Draws ${pct(t.drawPct)} · Takeouts ${pct(t.takeoutPct)}</small><small>Hammer ${t.hammerConversions}/${t.hammerEnds} · Steals ${t.steals}</small></div>`;
  }).join('')}</div></section>`;
}
export function endExplanation(m) {
  const s = m.summary, last = m.history.at(-1), name = t => t === 0 ? 'Foxes' : 'Herons';
  if (!s || !last) return '';
  const result = s.team === null ? 'Blank end.' : s.team !== last.hammer
    ? `${name(s.team)} stole ${s.points} without hammer.` : `${name(s.team)} scored ${s.points} and lose the hammer.`;
  return `${result} ${m.phase === 'finished' ? 'The match is complete.' : s.team === null
    ? `${name(last.nextHammer)} retain the hammer.` : `${name(last.nextHammer)} ${s.team !== last.hammer ? 'keep' : 'take'} the hammer.`}`;
}
export function currentFeedback(app) {
  const m = app.match;
  if (app.replay?.playing) return 'Replay only. Score, turn and called shot are unchanged.';
  if (app.screen === 'drill-picker') return `Board preview: ${DRILLS[app.drill.index].name}. Choose a challenge from the list.`;
  if (app.drill?.result) return app.drill.result.explanation;
  if (app.advice?.pending) return 'Skip is comparing legal shots… T or adjust aim to cancel.';
  if (['end', 'finished'].includes(m.phase)) return endExplanation(m);
  if (/^(Five-rock rule:|Hogged:|Out of play:)/.test(m.message)) return m.message;
  if (app.thinking) return 'Comparing draws, guards, freezes and takeouts…';
  return m.message;
}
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
    const replaying = !!app.replay?.playing;
    const drill = app.drill ? DRILLS[app.drill.index] : null;
    const picker = app.screen === 'drill-picker';
    const review = !!app.drill?.result || ['end', 'finished'].includes(m.phase);
    const locked = replaying || app.screen !== 'game' || m.phase !== 'aim' || ai;
    const t = TEAMS[m.current];
    panel.classList.toggle('drill-mode', !!drill);
    set('turn-label', picker ? 'CLUB DRILLS / PICKER' : drill ? `CLUB DRILL ${app.drill.index + 1} / ${DRILLS.length}` : app.bonspiel ? `BONSPIEL · ${BONSPIEL_ROUNDS[app.bonspiel.round].name.toUpperCase()}` : review ? 'DISTANCES CONFIRMED' : app.screen === 'start' ? 'NIGHT SHEET PREVIEW' : rolling ? (app.sweeping ? 'BRUSHING THE PEBBLE' : 'STONE ON THE ICE') : ai && app.screen === 'game' ? 'THE CLUB SKIP IS THINKING' : 'YOUR DELIVERY');
    set('team-label', picker ? 'Choose a drill' : drill ? drill.name : review ? m.phase === 'finished' ? 'Match complete' : `End ${m.end} complete` : t.name);
    document.getElementById('team-label').style.color = t.light;
    set('stone-label', picker ? `${DRILLS.length} CHALLENGES · SAVED BEST STARS` : drill ? `${review ? 'SHOT COMPLETE' : 'ONE FOXES DELIVERY'} · HAMMER` : review ? '16 STONES DELIVERED · REVIEW THE HOUSE' : `${rolling ? 'Stone' : 'Next stone'} ${Math.min(8, m.used[m.current] + (rolling ? 0 : 1))} of 8 · ${m.hammer === m.current ? 'Hammer' : 'No hammer'}`);
    set('review-copy', picker ? `Preview: ${drill.name}. Choose a drill on the left to start your one-stone challenge.` : drill ? 'One shot, one decision. Review your result, retry the same board, or replay your delivery.' : 'All sixteen stones are delivered. Review the button measurements, then continue with the end summary.');
    document.getElementById('aim-controls').hidden = picker || rolling || review;
    document.getElementById('rolling-controls').hidden = !rolling;
    document.getElementById('review-controls').hidden = !picker && !review;
    set('weight-value', app.aim.weight.toFixed(1) + ' m');
    document.getElementById('weight').value = String(app.aim.weight);
    document.getElementById('weight').disabled = locked;
    set('spin', app.aim.spin === 1 ? '↻ In-turn (CW)' : '↺ Out-turn (CCW)');
    for (const el of panel.querySelectorAll('button')) el.disabled = locked;
    document.getElementById('replay').disabled = !['game', 'drill-result'].includes(app.screen) || rolling || !app.replay?.available;
    set('replay', replaying ? 'Close replay B' : 'Replay B');
    document.getElementById('replay-controls').hidden = !replaying;
    document.getElementById('replay-bar').value = app.replay?.progress ?? 0;
    set('replay-progress', `${Math.round((app.replay?.progress ?? 0) * 100)}%`);
    set('advice', app.advice?.pending ? 'Cancel skip T' : 'Ask skip T');
    document.getElementById('advice').title = m.message.startsWith('Skip suggests:') ? m.message : 'Ask skip for a legal shot (T)';
    const sweep = document.getElementById('sweep');
    sweep.disabled = replaying || app.screen !== 'game' || !rolling || ai;
    sweep.setAttribute('aria-pressed', String(app.sweeping));
    const carryDrill = drill?.id === 'carry', active = m.stones.find(s => s.id === m.activeId);
    set('brush-state', carryDrill && rolling ? active?.y >= 30 ? 'BRUSH NOW · Hold Space or this button until rest.' : 'Wait to brush: let the stone reach 30 m first.' : app.sweeping ? 'BRUSHING · MORE CARRY / LESS CURL' : ai ? 'The Herons’ skip brushes when needed.' : 'Press and hold the button, Space, or the ice.');
    const live = app.telemetry;
    if (rolling && live) {
      set('live-telemetry', `${live.speed.toFixed(2)} m/s  ·  ${live.weight.toFixed(1)} m release\n${live.spin === 1 ? '↻ CW / right curl' : '↺ CCW / left curl'}  ·  hog ${live.split === null ? '—' : live.split.toFixed(2) + 's'}\nBrush ${live.brushing.toFixed(1)}s  ·  ${carryLabel(live)}\nProjected: ${live.outcome ? scoreLabel(live.outcome.score) : 'calculating…'}`);
    }
    const deliver = document.getElementById('deliver');
    deliver.textContent = rolling ? app.sweeping ? 'Brushing the pebble…' : 'Hold Space to brush' : ai ? 'Skip is choosing a shot…' : 'Deliver stone     ↵';
    set('feedback', currentFeedback(app));
    document.getElementById('feedback').title = currentFeedback(app);
    document.getElementById('last-delivery').hidden = replaying || rolling || review || app.screen !== 'game' || !app.report;
    const lastDelivery = document.getElementById('last-delivery');
    const brief = app.report?.brief ?? '';
    if (lastDelivery.dataset?.brief !== brief) {
      set('last-delivery', brief);
      if (app.report?.grade) {
        const grade = app.report.grade;
        lastDelivery.innerHTML = `Last: <span class="shot-grade">${grade.pct}%</span> ${grade.label} · brush ${m.sweepTime.toFixed(1)}s`;
      }
      if (lastDelivery.dataset) lastDelivery.dataset.brief = brief;
    }
    document.getElementById('last-delivery').title = app.report?.text ?? '';
    panel.classList.toggle('sweeping', app.sweeping);
    set('speed', `Pace ${app.speed === 5 ? '1' : app.speed === 8 ? '1.6' : '2.4'}×`);
    set('mute', app.muted ? 'Sound off' : 'Sound on');
    document.getElementById('mute').setAttribute('aria-pressed', String(app.muted));
    document.getElementById('measure').setAttribute('aria-pressed', String(app.measure));
    document.getElementById('measure').classList.toggle('selected', app.measure);
    set('pause', app.screen === 'pause' ? 'Resume ▷' : 'Pause Ⅱ');
    const type = replaying ? '' : app.screen !== 'game' ? app.screen : ['end', 'finished'].includes(m.phase) ? m.phase : '';
    const key = `${type}:${app.settings.mode}:${app.settings.iceSheetId}:${app.settings.rivalSkipId}:${app.settings.ends}:${app.settings.difficulty}:${app.settings.hammer}:${m.history.length}:${m.phase}:${replaying}:${!!app.replay?.available}:${app.drill?.index}:${app.drill?.attempts}:${app.drill?.result?.stars}:${app.bestStars?.join(',')}:${app.bonspiel?.round}:${app.bonspielProgress?.round}:${app.bonspielProgress?.champion}`;
    if (key === menuKey) return;
    menuKey = key;
    menu.hidden = !type; menu.className = `menu ${type}`;
    menu.setAttribute('role', type === 'drill-result' ? 'dialog' : 'region');
    menu.setAttribute('aria-label', type === 'drill-result' ? 'Club drill result' : type === 'drill-picker' ? 'Choose a club drill' : 'Match menu');
    if (!type) { menu.innerHTML = ''; return; }
    if (type === 'start') {
      menu.innerHTML = `<div class="eyebrow">WELCOME TO THE NIGHT SHEET</div><h1>The lanterns are lit.</h1>
        <span class="row-label">YOUR OPPONENT</span><div class="row">
        <button data-action="mode" data-value="solo" class="${app.settings.mode === 'solo' ? 'selected' : ''}">Solo vs. the club skip</button>
        <button data-action="mode" data-value="local" class="${app.settings.mode === 'local' ? 'selected' : ''}">Two players · hot-seat</button></div>
        <div class="setup-pair">
        <fieldset class="setup-options"><legend class="row-label">ALPINE ICE SHEETS</legend><div class="option-grid">${ICE_SHEETS.map(sheet => `<button data-action="ice-sheet" data-value="${sheet.id}" title="${sheet.name}: ${sheet.description}" aria-pressed="${getIceSheet(app.settings.iceSheetId).id === sheet.id}" class="${getIceSheet(app.settings.iceSheetId).id === sheet.id ? 'selected' : ''}">${sheet.name.replace('Sheet ', '')}</button>`).join('')}</div></fieldset>
        <fieldset class="setup-options" ${app.settings.mode === 'local' ? 'disabled' : ''}><legend class="row-label">RIVAL SKIP / SOLO</legend><div class="option-grid">${RIVAL_SKIPS.map(skip => `<button data-action="rival-skip" data-value="${skip.id}" ${app.settings.mode === 'local' ? 'disabled' : ''} title="${skip.description}" aria-pressed="${getRivalSkip(app.settings.rivalSkipId).id === skip.id}" class="${getRivalSkip(app.settings.rivalSkipId).id === skip.id ? 'selected' : ''}">${skip.name}<small>${skip.title}</small></button>`).join('')}</div></fieldset>
        </div><div class="setup-pair"><div><span class="row-label">MATCH LENGTH</span><div class="row">${[4, 6, 8].map(n => `<button data-action="ends" data-value="${n}" class="${app.settings.ends === n ? 'selected' : ''}">${n} ends</button>`).join('')}</div></div>
        <fieldset class="difficulty-options" ${app.settings.mode === 'local' ? 'disabled' : ''}><legend class="row-label">SOLO SKIP / DIFFICULTY</legend><div class="row">${['apprentice', 'club', 'veteran'].map(level => `<button data-action="difficulty" data-value="${level}" ${app.settings.mode === 'local' ? 'disabled' : ''} class="${(app.settings.difficulty ?? 'club') === level ? 'selected' : ''}">${level[0].toUpperCase() + level.slice(1)}</button>`).join('')}</div></fieldset>
        </div>
        <span class="row-label">FIRST HAMMER / LAST STONE</span><div class="row">${TEAMS.map((team, i) => `<button data-action="hammer" data-value="${i}" class="${(app.settings.hammer ?? 0) === i ? 'selected' : ''}">${team.name}</button>`).join('')}</div>
        <div class="row start-row"><button class="primary" data-action="start">Step onto the ice  ↵</button><button data-action="help">How to play</button></div>
        <div class="row club-entry"><button data-action="drill-picker">Club drills <span>· ${DRILLS.length} one-stone challenges →</span></button></div>
        <div class="row cup-entry"><button data-action="bonspiel-start">Alpine Bonspiel Cup <span>${app.bonspielProgress?.champion ? 'Champion · Play again →' : `${getBonspielRound(app.bonspielProgress).name} · ${(app.bonspielProgress?.round ?? 0) + 1}/3 →`}</span></button></div>
        <p class="fine">${app.settings.mode === 'solo' ? `You lead the Ember Foxes · ${app.settings.hammer === 1 ? 'Herons deliver last.' : 'first hammer is yours.'}` : `${TEAMS[app.settings.hammer ?? 0].name} deliver last. Share the controls.`}</p>`;
    } else if (type === 'drill-picker') {
      menu.innerHTML = `<div class="eyebrow">TACTICAL CLUB DRILLS / ONE STONE EACH</div><h1>Make the shot that matters.</h1>
        <p class="intro">One shot per board · Best stars saved on this browser.</p>
        <div class="drill-list">${DRILLS.map((d, i) => `<button data-action="drill" data-value="${i}"><span class="drill-heading"><strong>${i + 1}. ${d.name}</strong><span class="stars" aria-label="Best ${app.bestStars?.[i] ?? 0} of 3 stars">${starLabel(app.bestStars?.[i] ?? 0)}</span></span><span class="drill-lesson">${d.lesson}</span></button>`).join('')}</div>
        <p class="fine">3 stars: precise counter / clean double · 2: goal met with less precision.<br>Ask skip for a proven Alpine line (maximum 2 stars).</p>
        <div class="row"><button data-action="home">Back to setup</button></div>`;
    } else if (type === 'drill-result') {
      const r = app.drill.result;
      menu.innerHTML = `<div class="eyebrow">CLUB DRILL ${app.drill.index + 1} / ${DRILLS.length} · ATTEMPT ${app.drill.attempts}</div>
        <h1>${r.success ? 'A shot worth keeping.' : 'Read it. Try it again.'}</h1>
        <div class="result-stars stars" aria-label="${r.stars} of 3 stars">${starLabel(r.stars)}</div>
        <p class="result-outcome">${r.success ? 'SUCCESS' : 'NOT QUITE'} · ${drill.name}</p>
        <p class="intro">${r.explanation}</p><p class="fine">${r.adviceUsed ? 'Skip advice used · maximum two stars.' : 'No skip advice used.'} Best: ${starLabel(app.bestStars[app.drill.index])}</p>
        <div class="row start-row"><button class="primary" data-action="retry-drill">Retry ↵</button><button data-action="next-drill">${app.drill.index === DRILLS.length - 1 ? 'Next drill · loop to 1' : 'Next drill →'}</button></div>
        <div class="row"><button data-action="replay">Replay shot · B</button><button data-action="drill-picker">Drill picker</button></div>
        <div class="row"><button data-action="home">Back to setup</button></div>`;
    } else if (type === 'pause') {
      menu.innerHTML = `<div class="eyebrow">A MOMENT BY THE FIRE</div><h1>The ice can wait.</h1><p class="intro">${drill ? 'Drill paused. Retry restores the original board and aim.' : 'Match paused. Every stone is right where you left it.'}</p>
        <div class="row"><button class="primary" data-action="resume">Back to the sheet ↵</button><button data-action="help">Rules & controls</button></div>
        ${drill ? '<div class="row"><button data-action="retry-drill">Retry current drill</button><button data-action="drill-picker">Drill picker</button></div>' : ''}
        <div class="row"><button data-action="home">${drill ? 'Back to setup' : 'End match / setup'}</button></div>`;
    } else if (type === 'help') {
      menu.classList.add('help');
      menu.innerHTML = `<div class="eyebrow">THE CLUB HANDBOOK</div><h1>A good line goes a long way.</h1><div class="rules-grid">
        <p><strong>01 / AIM & WEIGHT</strong>Click to aim and set draw weight. A/D: fine line. W/S or wheel: weight. 1 guard, 2 draw, 3 takeout.</p>
        <p><strong>02 / RELEASE & BRUSH</strong>Enter delivers. Hold Space / ice to brush. Q/E: spin. T: ask skip. B: replay; Esc/Enter closes.</p>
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
      const heading = finished ? `${TEAMS[winner].short} win the night.` : s.team === null ? 'A blank on the board.' : `${s.points} for the ${TEAMS[s.team].name}.`;
      const steal = s.team !== null && s.team !== last.hammer;
      const ranks = [0, 0];
      const cup = app.bonspiel;
      const cupLabel = winner !== 0 ? 'Retry Round' : cup?.round === 2 ? 'Bonspiel Champion!' : cup?.round === 0 ? 'Advance to Semifinal' : 'Advance to Final';
      const action = finished ? cup ? cup.round === 2 && winner === 0 ? 'home' : 'bonspiel-next' : 'rematch' : 'next';
      menu.innerHTML = `<div class="eyebrow">${cup ? `BONSPIEL · ${BONSPIEL_ROUNDS[cup.round].name.toUpperCase()} · ` : ''}${finished ? 'MATCH COMPLETE' : `END ${m.end} · ${steal ? 'A STEAL' : s.points ? 'SCORE CONFIRMED' : 'BLANK END'}`}</div><h1 class="summary-title">${finished && cup?.round === 2 && winner === 0 ? 'Bonspiel Champion!' : heading}</h1>
        ${finished ? `<p class="final-score">FINAL SCORE ${m.totals[0]} — ${m.totals[1]}</p>` : ''}
        <div class="hammer-pair"><div>THIS END’S HAMMER <strong>${TEAMS[last.hammer].name}</strong></div><div>${finished ? 'NEXT MATCH / FIRST HAMMER' : 'NEXT END’S HAMMER'} <strong>${TEAMS[finished ? cup ? 0 : app.settings.hammer ?? 0 : last.nextHammer].name}</strong></div></div>
        ${broadcastStats(m.stats)}
        <div class="distance-heading">DISTANCE TO BUTTON <span>GOLD = SCORING</span></div>
        <div class="distance-grid">${s.ranked.map(stone => `<div class="distance-row"><span><i style="background:${TEAMS[stone.team].color}"></i>${TEAMS[stone.team].short} #${++ranks[stone.team]}</span><span class="${s.scoring.includes(stone.id) ? 'scoring' : ''}">${stone.distance.toFixed(2)} m</span></div>`).join('')}</div>
        ${!s.ranked.length ? '<p class="intro">No stones biting the house. Hammer is retained.</p>' : ''}
        <p class="end-explanation">${endExplanation(m)}</p>
        <div class="summary-actions"><button class="primary" data-action="${action}">${finished ? cup ? cupLabel : 'Play the rematch' : 'Sweep a fresh end'} ↵</button>
        ${app.replay?.available ? '<button data-action="replay" class="summary-replay">Replay last shot · B</button>' : ''}</div>`;
    }
  }
  return { update };
}
