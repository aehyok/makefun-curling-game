// Brass match board, remaining-stone rack and the tactical measurement inset.
import { TEAMS, COLORS, ICE } from './config.js';
import { circle, line, roundRect, text, label } from './drawing.js';
import { scoreEnd } from './curling-rules.js';
import { drawHouse } from './rink-renderer.js';
import { drawStone } from './stone-renderer.js';
import { carryLabel } from './shot-telemetry.js';
import { DRILLS } from './tactical-drills.js';
import { getIceSheet } from './ice-sheets.js';
import { getRivalSkip } from './rival-skips.js';
export function drawHud(c, app) {
  const m = app.match;
  const sheet = getIceSheet(app.screen === 'start' ? app.settings.iceSheetId : m.iceSheetId);
  const skip = getRivalSkip(app.screen === 'start' ? app.settings.rivalSkipId : m.rivalSkipId);
  label(c, `${sheet.name.toUpperCase()}  /  EST. 1924`, 34, 25, 11, COLORS.gold);
  text(c, 'Emberfrost', 31, 68, 43, '#f7e7c5', 'left', 'Georgia, serif');
  label(c, 'C U R L I N G   C L U B', 35, 92, 14, '#c0d7cd');
  text(c, (app.screen === 'start' ? app.settings.mode : m.mode) === 'solo' && !app.drill ? `${skip.name} · ${skip.title}`
    : 'A little fire. A little frost. A very good line.', 35, 112, 13, '#a8c0b5', 'left', 'Georgia, serif');
  roundRect(c, 452, 43, 796, 87, 7, '#453b2b', '#c7a969');
  roundRect(c, 457, 48, 786, 77, 4, '#152d30', '#776b49');
  if (app.screen === 'drill-picker') {
    label(c, 'TACTICAL CLUB DRILLS / CHOOSE A CHALLENGE', 475, 66, 11, COLORS.gold);
    text(c, 'Make one shot count.', 475, 92, 24, '#f7e7c5', 'left', 'Georgia, serif');
    text(c, `Board preview: ${DRILLS[app.drill.index].name}. Choose any drill from the list.`, 475, 114, 12, '#d4e4d5');
    label(c, 'DRILL PICKER', 104, 151, 19, '#ffdfa2');
    label(c, `${DRILLS.length} TACTICAL CHALLENGES`, 276, 151, 15, '#eee2c4');
    label(c, 'ONE FOXES DELIVERY PER DRILL', 625, 151, 14, '#c4dfd1');
    label(c, 'BEST STARS SAVED HERE', 1230, 151, 13, COLORS.gold, 'right');
  } else if (app.drill) {
    const d = DRILLS[app.drill.index], best = app.bestStars[app.drill.index];
    label(c, `TACTICAL CLUB DRILLS  /  ${app.drill.index + 1} OF ${DRILLS.length}`, 475, 66, 11, COLORS.gold);
    text(c, d.name, 475, 92, 24, '#f7e7c5', 'left', 'Georgia, serif');
    label(c, `BEST ${'★'.repeat(best)}${'☆'.repeat(3 - best)}`, 1224, 89, 16, '#f2d397', 'right');
    text(c, d.objective, 475, 114, 12, '#d4e4d5');
    label(c, `DRILL ${app.drill.index + 1} / ${DRILLS.length}`, 104, 151, 19, '#ffdfa2');
    label(c, 'FOXES HAMMER · LAST STONE', 276, 151, 15, '#eee2c4');
    label(c, 'ONE DELIVERY · NO OPPONENT TURN', 625, 151, 14, '#c4dfd1');
    label(c, app.drill.result ? 'SHOT GRADED' : app.drill.index === 3 ? 'TRAILING 3–4 · NEED TWO' : 'MAKE YOUR PLAN', 1230, 151, 13, COLORS.gold, 'right');
  } else {
    label(c, 'TEAM / SCORE BY END', 475, 66, 11, COLORS.gold);
    const columns = Math.max(m.ends, m.history.length, m.end), cell = Math.min(45, 420 / columns);
    const start = 721;
    for (let i = 0; i < columns; i++) {
      const x = start + i * cell;
      if (i + 1 === m.end) roundRect(c, x - 17, 51, 34, 70, 3, '#c6a66e20', '#b69d6360');
      label(c, i >= m.ends ? '+' + (i - m.ends + 1) : String(i + 1), x, 66, 12, i + 1 === m.end ? '#ffe0a0' : '#a5bbb4', 'center');
      for (let t = 0; t < 2; t++) {
        const entry = m.history[i];
        const value = entry ? String(entry.team === t ? entry.points : 0) : '·';
        label(c, value, x, 88 + t * 27, 18, entry ? '#f2e7cd' : '#688589', 'center');
      }
    }
    for (let t = 0; t < 2; t++) {
      const y = 88 + t * 27;
      circle(c, 476, y - 5, 6, TEAMS[t].color);
      label(c, TEAMS[t].name, 489, y, 17, TEAMS[t].light);
      if (m.hammer === t) { label(c, 'H', 674, y - 1, 11, '#ffe7b2', 'center'); circle(c, 674, y - 5, 10, null, '#c7a164', 1); }
      label(c, String(m.totals[t]), 1203, y + 2, 28, '#ffe0a1', 'center');
    }
    line(c, 1164, 51, 1164, 122, '#a2966260', 1);
    label(c, 'TOTAL', 1203, 66, 11, COLORS.gold, 'center');
    label(c, m.end > m.ends ? `EXTRA END ${m.end - m.ends}` : `END ${m.end} OF ${m.ends}`, 104, 151, 19, '#ffdfa2');
    label(c, `HAMMER: ${TEAMS[m.hammer].name.toUpperCase()}`, 248, 151, 15, '#eee2c4');
    label(c, 'STONES LEFT', 512, 152, 13, '#e0d2ad');
    for (let t = 0; t < 2; t++) {
      const x = t === 0 ? 628 : 984, dots = x + (t === 0 ? 92 : 100);
      label(c, `${TEAMS[t].short} ${8 - m.used[t]}`, x, 152, 15, TEAMS[t].light);
      for (let i = 0; i < 8; i++) circle(c, dots + i * 15, 147, 4.5, i < 8 - m.used[t] ? TEAMS[t].color : '#203b40', '#9cb5a750', .8);
    }
  }
  const carryDrill = app.drill?.index === 1 && m.phase === 'rolling';
  const active = m.stones.find(s => s.id === m.activeId);
  const phaseLabel = carryDrill ? active?.y >= 30 ? 'BRUSH NOW · HOLD SPACE FOR CARRY' : 'SHORT WEIGHT · WAIT UNTIL 30 M' : app.sweeping ? `SWEEP!  ${carryLabel(app.telemetry)} · LESS CURL` : m.phase === 'rolling' ? 'STONE IN MOTION · HOLD SPACE TO BRUSH' : 'CLICK TO AIM · ENTER TO DELIVER';
  if (app.screen === 'game' && ['aim', 'rolling'].includes(m.phase)) {
    roundRect(c, 80, 207, 376, 32, 16, app.sweeping ? '#114f58ed' : '#eff2dbd9', '#4d7b7c70');
    circle(c, 97, 223, 4, app.sweeping ? '#b4ffe7' : '#48717a');
    label(c, phaseLabel, 109, 227, 12, app.sweeping ? '#d8fff2' : '#305b65');
  }
  if (m.delivered < 5 && ['aim', 'rolling'].includes(m.phase)) {
    roundRect(c, 80, 248, 328, 30, 7, '#f5d58ce8', '#b18940');
    label(c, `FIVE-ROCK FGZ · ${5 - m.delivered} PROTECTED THROWS LEFT`, 95, 268, 12, '#554322');
  }
  drawInset(c, m);
  text(c, 'AIM  Click / A D     WEIGHT  Wheel / W S     SPIN  Q E / R     DELIVER  Enter     BRUSH  Hold Space / Mouse', 35, 710, 11, '#aec6ba');
  text(c, 'T Skip  B Replay  P Pause  H Rules  M Mute', 1246, 710, 11, '#aec6ba', 'right');
}
function drawInset(c, m) {
  const score = scoreEnd(m.stones), x = 1055, y = 620, scale = 76;
  roundRect(c, 984, 534, 264, 153, 8, '#142e32', '#526b65');
  label(c, 'BUTTON ZOOM / METERS TO CENTER', 996, 553, 11, '#dfc58c');
  c.save(); c.beginPath(); c.arc(x, y, 60, 0, Math.PI * 2); c.clip();
  drawHouse(c, x, y, scale);
  for (const s of score.ranked) {
    const px = x + (s.y - ICE.tee) * scale, py = y + s.x * scale;
    const scoring = score.scoring.includes(s.id);
    circle(c, x, y, s.distance * scale, null, scoring ? '#886427d0' : '#214d6c60', scoring ? 1.5 : .8);
    c.setLineDash([3, 3]); line(c, x, y, px, py, scoring ? '#8d652f' : '#477583', 1); c.setLineDash([]);
    drawStone(c, s, px, py, scale, scoring);
  }
  c.restore(); circle(c, x, y, 61, null, '#b29962', 1.5);
  label(c, score.points ? `${TEAMS[score.team].short} LIE ${score.points}` : 'OPEN HOUSE', 1126, 576, 12, score.points ? TEAMS[score.team].light : '#c0d3c7');
  const ranks = [0, 0];
  for (let i = 0; i < Math.min(3, score.ranked.length); i++) {
    const s = score.ranked[i], py = 602 + i * 25;
    circle(c, 1129, py - 4, 4, TEAMS[s.team].color);
    label(c, `#${++ranks[s.team]}  ${s.distance.toFixed(2)} m`, 1139, py, 12, score.scoring.includes(s.id) ? '#ffe0a0' : '#b6ccc1');
  }
  if (!score.ranked.length) text(c, 'Bite the house', 1126, 603, 12, '#a8c1b5');
  roundRect(c, 1004, 658, 98, 18, 9, '#10252be0', '#526b65');
  line(c, 1014, 667, 1052, 667, '#e6f0e4', 2);
  line(c, 1014, 664, 1014, 670, '#e6f0e4', 1);
  line(c, 1052, 664, 1052, 670, '#e6f0e4', 1);
  text(c, '0.5 m', 1060, 671, 10, '#e6f0e4');
}
