(() => {
  const teams = [
    { id: 'india', flag: '🇮🇳', name: 'India', colors: '#22856a' },
    { id: 'australia', flag: '🇦🇺', name: 'Australia', colors: '#d3b748' },
    { id: 'england', flag: '🏴', name: 'England', colors: '#789bd3' },
    { id: 'newzealand', flag: '🇳🇿', name: 'New Zealand', colors: '#d9e2ee' },
    { id: 'southafrica', flag: '🇿🇦', name: 'South Africa', colors: '#4caa79' },
    { id: 'pakistan', flag: '🇵🇰', name: 'Pakistan', colors: '#55a678' },
    { id: 'srilanka', flag: '🇱🇰', name: 'Sri Lanka', colors: '#d8ad46' }
  ];
  const formats = [
    { id: 'quick', title: 'Quick Match', icon: 'Q', overs: 2, target: 42, detail: 'A short, high-pressure night game.', length: '2 OVERS' },
    { id: 'worldcup', title: 'T20 World Cup', icon: 'T20', overs: 20, target: 180, detail: 'Big-stage T20 rules and a full innings.', length: '20 OVERS' },
    { id: 'test', title: 'Test Cricket', icon: '5D', overs: 90, target: 0, detail: 'A long-form Test innings, played over a day.', length: '90-OVER DAY' }
  ];
  const firstNames = ['Aarav','Kabir','Ishaan','Rohan','Dev','Neel','Arjun','Vihaan','Kiran','Sameer','Rehan','Yash','Milan','Adil','Naveen','Zayan','Taran','Aman','Sahil','Ravi'];
  const lastNames = ['Malik','Sharma','Kapoor','Mehta','Khan','Iyer','Patel','Singh','Rao','Joshi','Perera','Das','Bose','Reddy','Nair','Fernando','Silva','Dutta','Bhat','Sethi'];
  const roles = ['WK','BAT','BAT','BAT','AR','AR','BOWL','BOWL','BOWL','BOWL','BOWL','BAT','AR','BOWL','WK'];
  const roleNames = { WK: 'KEEPER', BAT: 'BATTER', AR: 'ALL-ROUNDER', BOWL: 'BOWLER' };
  const setup = { step: 'format', format: 'quick', home: 'india', away: 'australia', selected: new Set(), call: null, coinOutcome: null, winner: null, decision: null, field: 'balanced', dialogue: 0, flipping: false };
  const screen = document.getElementById('setup-screen');
  const content = document.getElementById('setup-content');
  const visual = document.getElementById('setup-visual');
  const progress = document.getElementById('setup-progress');
  const quote = document.getElementById('captain-quote');
  const stepLabel = document.getElementById('setup-step-label');
  const steps = ['format','teams','squad','toss','field','talk'];
  const stepNames = ['MATCH TYPE','NATIONAL TEAMS','YOUR PLAYING XI','THE TOSS','FIELD PLACEMENT','CAPTAIN’S CHAT'];
  const selectedTeam = (id) => teams.find((team) => team.id === id) || teams[0];
  const selectedFormat = () => formats.find((format) => format.id === setup.format) || formats[0];
  const rosterFor = (teamId) => {
    const team = selectedTeam(teamId);
    const offset = teams.findIndex((t) => t.id === teamId) * 3;
    return Array.from({ length: 15 }, (_, i) => ({
      id: `${teamId}-${i}`,
      name: `${firstNames[(i + offset) % firstNames.length]} ${lastNames[(i * 3 + offset + 2) % lastNames.length]}`,
      role: roles[i],
      captain: i === 0,
      team: team.name
    }));
  };
  const currentRoster = () => rosterFor(setup.home);

  function updateProgress() {
    const index = steps.indexOf(setup.step);
    screen.dataset.step = setup.step;
    progress.innerHTML = steps.map((_, i) => `<i class="progress-step ${i < index ? 'done' : i === index ? 'current' : ''}"></i>`).join('');
    stepLabel.textContent = `PRE-MATCH  ·  ${String(index + 1).padStart(2, '0')} / 06  ·  ${stepNames[index]}`;
    visual.classList.toggle('is-talking', setup.step === 'talk');
    quote.classList.toggle('hidden', setup.step !== 'talk');
  }

  function actions(nextLabel, back = true, disabled = false) {
    return `<div class="setup-actions">${back ? '<button class="setup-back" id="setup-back" type="button">BACK</button>' : ''}<button class="setup-next" id="setup-next" type="button" ${disabled ? 'disabled' : ''}>${nextLabel}</button></div>`;
  }

  function backButton() {
    const button = document.getElementById('setup-back');
    if (button) button.addEventListener('click', () => { setup.step = steps[Math.max(0, steps.indexOf(setup.step) - 1)]; render(); });
  }

  function teamsOptions(selected) {
    return teams.map((team) => `<option value="${team.id}" ${team.id === selected ? 'selected' : ''}>${team.flag}  ${team.name}</option>`).join('');
  }

  function renderFormat() {
    content.innerHTML = `<h3>Choose your match.</h3><p class="setup-lead">Pick a format. The lights are waiting.</p><div class="format-grid">${formats.map((f) => `<button class="format-card ${setup.format === f.id ? 'selected' : ''}" data-format="${f.id}" type="button"><span class="format-icon">${f.icon}</span><b>${f.title}</b><span class="format-length">${f.length}</span><small>${f.detail}</small></button>`).join('')}</div>${actions('CHOOSE TEAMS', false)}`;
    content.querySelectorAll('[data-format]').forEach((button) => button.addEventListener('click', () => { setup.format = button.dataset.format; renderFormat(); }));
    document.getElementById('setup-next').addEventListener('click', () => { setup.step = 'teams'; render(); });
  }

  function renderTeams() {
    content.innerHTML = `<h3>Set up the fixture.</h3><p class="setup-lead">Choose your country and tonight’s rivals.</p><div class="team-selects"><label class="team-field">YOUR TEAM<select id="select-home">${teamsOptions(setup.home)}</select></label><label class="team-field">OPPOSITION<select id="select-away">${teamsOptions(setup.away)}</select></label></div><div class="team-vs">THE BIG NIGHT · FLOODLIGHTS ON</div><div class="setup-team-note">Your team: <b>${selectedTeam(setup.home).flag} ${selectedTeam(setup.home).name}</b><br>Captain and squad selection come next. Opponents field a full XI.</div>${actions('SELECT YOUR SQUAD')}`;
    const home = document.getElementById('select-home'), away = document.getElementById('select-away');
    home.addEventListener('change', () => { if (home.value === setup.away) { home.value = setup.home; return; } setup.home = home.value; setup.selected = new Set(currentRoster().slice(0, 11).map((p) => p.id)); renderTeams(); });
    away.addEventListener('change', () => { if (away.value === setup.home) { away.value = setup.away; return; } setup.away = away.value; renderTeams(); });
    backButton();
    document.getElementById('setup-next').addEventListener('click', () => { setup.step = 'squad'; render(); });
  }

  function renderSquad() {
    const roster = currentRoster();
    const players = roster.map((p, i) => `<label class="squad-player"><input type="checkbox" data-player="${p.id}" ${setup.selected.has(p.id) ? 'checked' : ''}><span class="player-number">${String(i + 1).padStart(2, '0')}</span><span class="squad-name">${p.name}${p.captain ? ' · CAPTAIN' : ''}</span><span class="squad-role">${roleNames[p.role]}</span></label>`).join('');
    content.innerHTML = `<h3>Pick your playing XI.</h3><p class="setup-lead">Choose 11 from your 15-player squad. Build a balanced side.</p><div class="squad-meter"><span>${selectedTeam(setup.home).flag} ${selectedTeam(setup.home).name} · SQUAD</span><b id="squad-count">${setup.selected.size} / 11 SELECTED</b></div><div class="squad-list">${players}</div><div class="setup-error" id="squad-error"></div>${actions('CALL THE TOSS', true, setup.selected.size !== 11)}`;
    content.querySelectorAll('[data-player]').forEach((input) => input.addEventListener('change', () => {
      if (input.checked && setup.selected.size >= 11) { input.checked = false; document.getElementById('squad-error').textContent = 'Your XI has 11 players. Remove one before adding another.'; return; }
      if (input.checked) setup.selected.add(input.dataset.player); else setup.selected.delete(input.dataset.player);
      document.getElementById('squad-count').textContent = `${setup.selected.size} / 11 SELECTED`;
      document.getElementById('setup-next').disabled = setup.selected.size !== 11;
      document.getElementById('squad-error').textContent = '';
    }));
    backButton();
    document.getElementById('setup-next').addEventListener('click', () => { if (setup.selected.size === 11) { setup.step = 'toss'; setup.call = null; setup.coinOutcome = null; setup.winner = null; setup.decision = null; render(); } });
  }

  function renderToss() {
    const coinFace = setup.coinOutcome ? (setup.coinOutcome === 'heads' ? 'H' : 'T') : 'XI';
    let result = '';
    if (setup.flipping) {
      result = '<div class="toss-result">The coin is in the air…</div>';
    } else if (setup.winner) {
      const won = setup.winner === 'home';
      result = `<div class="toss-result">${won ? `${selectedTeam(setup.home).name} won the toss.` : `${selectedTeam(setup.away).name} won the toss.`} ${!won ? 'They have chosen to ' + setup.decision + '.' : ''}</div>`;
      if (won) result += `<p class="setup-lead">Captain ${currentRoster()[0].name.split(' ')[1]} — bat or field?</p><div class="decision-grid"><button class="decision-button ${setup.decision === 'bat' ? 'selected' : ''}" data-decision="bat" type="button">🏏 BAT FIRST</button><button class="decision-button ${setup.decision === 'field' ? 'selected' : ''}" data-decision="field" type="button">🥎 FIELD FIRST</button></div>`;
    } else result = `<div class="coin-call"><button data-call="heads" type="button">CALL HEADS</button><button data-call="tails" type="button">CALL TAILS</button></div>`;
    const ready = setup.winner && setup.decision && !setup.flipping;
    content.innerHTML = `<h3>Make the call.</h3><p class="setup-lead">Meet the match referee and call it in the air.</p><div class="coin-scene"><div class="coin ${setup.flipping ? 'flipping' : ''}" id="toss-coin">${coinFace}</div></div>${result}${actions('SET YOUR FIELD', true, !ready)}`;
    content.querySelectorAll('[data-call]').forEach((button) => button.addEventListener('click', () => {
      setup.call = button.dataset.call; setup.flipping = true; setup.winner = null; setup.coinOutcome = null; setup.decision = null;
      renderToss();
      window.setTimeout(() => {
        const calledHeads = setup.call === 'heads';
        setup.coinOutcome = Math.random() < .5 ? 'heads' : 'tails';
        setup.winner = (setup.coinOutcome === 'heads') === calledHeads ? 'home' : 'away';
        setup.decision = setup.winner === 'away' ? (Math.random() < .5 ? 'bat' : 'field') : null;
        setup.flipping = false;
        renderToss();
      }, 900);
    }));
    content.querySelectorAll('[data-decision]').forEach((button) => button.addEventListener('click', () => { setup.decision = button.dataset.decision; renderToss(); }));
    backButton();
    document.getElementById('setup-next').addEventListener('click', () => { if (ready) { setup.step = 'field'; render(); } });
  }

  const fieldPositions = {
    balanced: [[18,31],[27,17],[44,12],[69,15],[82,30],[86,61],[72,81],[45,88],[22,73]],
    attack: [[18,31],[29,18],[43,15],[60,18],[76,29],[82,55],[72,78],[45,82],[28,63]],
    defend: [[15,25],[31,13],[52,12],[76,20],[87,44],[88,70],[70,86],[42,89],[17,76]]
  };

  function renderField() {
    const placements = fieldPositions[setup.field];
    const pins = placements.map(([x,y], i) => `<i class="field-pin" style="left:${x}%;top:${y}%" title="${['Slip','Point','Cover','Mid off','Long off','Fine leg','Deep square','Long on','Mid wicket'][i]}"></i>`).join('');
    content.innerHTML = `<h3>Set the field.</h3><p class="setup-lead">Place nine fielders around the ring. The keeper and bowler are set.</p><div class="field-layout"><div class="field-map">${pins}</div><div class="field-name-list"><span><i></i> Slip</span><span><i></i> Point</span><span><i></i> Cover</span><span><i></i> Mid off</span><span><i></i> Long off</span><span><i></i> Fine leg</span><span><i></i> Square leg</span><span><i></i> Long on</span><span><i></i> Mid wicket</span></div></div><div class="field-presets">${[['defend','DEFENSIVE'],['balanced','BALANCED'],['attack','ATTACKING']].map(([id,label]) => `<button class="field-preset ${setup.field === id ? 'selected' : ''}" data-field="${id}" type="button">${label}</button>`).join('')}</div>${actions('WALK OUT TOGETHER')}`;
    content.querySelectorAll('[data-field]').forEach((button) => button.addEventListener('click', () => { setup.field = button.dataset.field; renderField(); }));
    backButton();
    document.getElementById('setup-next').addEventListener('click', () => { setup.step = 'talk'; setup.dialogue = 0; render(); });
  }

  function renderTalk() {
    const home = selectedTeam(setup.home), away = selectedTeam(setup.away), format = selectedFormat();
    const homeBatsFirst = setup.winner === 'home' ? setup.decision === 'bat' : setup.decision === 'field';
    const batting = homeBatsFirst ? home.name : away.name;
    const lines = [
      { who: `${currentRoster()[0].name.toUpperCase()} · CAPTAIN`, text: `We have picked our XI. Stay calm, watch the seam, and trust the shot.` },
      { who: `${away.name.toUpperCase()} · CAPTAIN`, text: `The crowd is loud tonight. Keep your line and make every ball count.` },
      { who: 'TEAM TALK · WALK TO THE MIDDLE', text: `${format.title} lights are on. ${batting} will bat first. Let’s play.` }
    ];
    const line = lines[setup.dialogue];
    quote.innerHTML = `<span class="quote-speaker">${line.who}</span>${line.text}`;
    content.innerHTML = `<h3 class="walk-in">The captains meet.</h3><p class="setup-lead">A quick word before the teams walk out.</p><div class="dialogue-card walk-in" key="${setup.dialogue}"><small>${line.who}</small>${line.text}</div><div class="setup-team-note" style="margin-top:10px">${home.flag} ${home.name} <b>vs</b> ${away.flag} ${away.name}<br>${format.title} · ${format.overs} overs · ${setup.field.toUpperCase()} field</div>${actions(setup.dialogue < 2 ? 'NEXT MOMENT' : 'START MATCH')}`;
    document.getElementById('setup-next').addEventListener('click', () => {
      if (setup.dialogue < 2) { setup.dialogue++; renderTalk(); }
      else {
        screen.classList.add('is-hidden');
        const isHomeWinner = setup.winner === 'home';
        const userBatsFirst = isHomeWinner ? setup.decision === 'bat' : setup.decision === 'field';
        const formatInfo = selectedFormat();
        const match = {
          format: formatInfo.id, label: formatInfo.title, overs: formatInfo.overs, target: formatInfo.target,
          home: selectedTeam(setup.home), away: selectedTeam(setup.away),
          squad: currentRoster().filter((p) => setup.selected.has(p.id)), tossWinner: setup.winner === 'home' ? selectedTeam(setup.home).name : selectedTeam(setup.away).name,
          tossDecision: setup.decision, batFirst: userBatsFirst, field: setup.field
        };
        window.dispatchEvent(new CustomEvent('boundary-match-start', { detail: match }));
      }
    });
  }

  function render() {
    content.classList.remove('page-enter');
    void content.offsetWidth;
    content.classList.add('page-enter');
    updateProgress();
    if (setup.step === 'format') renderFormat();
    else if (setup.step === 'teams') renderTeams();
    else if (setup.step === 'squad') renderSquad();
    else if (setup.step === 'toss') renderToss();
    else if (setup.step === 'field') renderField();
    else renderTalk();
  }

  setup.selected = new Set(currentRoster().slice(0, 11).map((p) => p.id));
  render();
})();
