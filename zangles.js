/* global pitch */
function buildRun(piece, order, bpm) {
  const unit = 15 / bpm;
  let tick = 0;
  const events = [];
  order.forEach((bar, index) => {
    for (const [key, length] of piece.bars[bar - 1]) {
      events.push({
        bar,
        index,
        key,
        length,
        start: tick * unit,
        end: (tick + length) * unit,
        hits: 0,
        samples: 0
      });
      tick += length;
    }
  });
  return { events, duration: tick * unit, beat: 4 * unit };
}
function assessTone(key, value, free) {
  if (!key) return value === null ? 'Stilte' : 'Rust even';
  if (value === null) return 'Geen toon';
  let diff = value - key;
  if (free) diff -= 12 * Math.round(diff / 12);
  return Math.abs(diff) <= 0.45 ? 'Juist' : diff < 0 ? 'Te laag' : 'Te hoog';
}
function passed(event) {
  return event.samples > 0 && event.hits * 2 >= event.samples;
}
function startLesson() {
  const $ = id => document.getElementById(id);
  const pieces = window.zangstukken;
  const piece = () => pieces[+$('piece').value];
  const mode = () => $('mode').value;
  const exam = () => ['exam', 'both'].includes(mode());
  const part = () => mode() === 'part';
  const say = t => ($('coach').textContent = t);
  const selection = () =>
    part()
      ? Array.from(
          { length: +$('last').value - $('first').value + 1 },
          (_, i) => i + +$('first').value
        )
      : piece().order;
  const bpm = () => (exam() ? piece().bpm : +$('speed').value);
  let audio,
    stream,
    frame,
    version = 0,
    busy = false,
    nodes = [],
    buffers = {};
  function lock(active) {
    busy = active;
    $('lesson')
      .querySelectorAll('select,input,button:not(#halt)')
      .forEach(el => (el.disabled = active));
    $('halt').hidden = !active;
    $('listen').hidden = exam() || active;
    $('voice').hidden = active;
    $('speed').disabled = active || exam();
    $('piece').disabled = active || mode() === 'both';
    $('backBar').disabled = active || +$('first').value <= 1;
    $('nextBar').disabled = active || +$('last').value >= piece().bars.length;
  }
  function stop() {
    version++;
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach(t => t.stop());
    stream = null;
    nodes.forEach(n => n.stop());
    nodes = [];
    lock(false);
    $('sheet')
      .querySelectorAll('.current,.activeBar')
      .forEach(el => el.classList.remove('current', 'activeBar'));
  }
  const keys = [60, 62, 64, 65, 67, 69, 71, 72];
  const names = ['do', 're', 'mi', 'fa', 'sol', 'la', 'si', 'do′'];
  // Each beat is beamed separately. The source contains only natural notes in C4–C5.
  function notation(bar, width, lead, num, final) {
    let tick = 0,
      svg = '';
    for (let i = 0; i < 5; i++)
      svg +=
        '<path stroke="#63615a" stroke-width=".85" d="M0 ' + (43 + i * 10) + 'H' + width + '"/>';
    svg += '<path stroke="currentColor" d="M' + (width - 0.6) + ' 43v40"/>';
    if (final)
      svg +=
        '<path stroke="currentColor" stroke-width="3" d="M' +
        (width - 1.5) +
        ' 43v40"/><path stroke="currentColor" d="M' +
        (width - 6) +
        ' 43v40"/>';
    if (lead)
      svg +=
        '<path stroke="currentColor" d="M.5 43v40"/><g transform="translate(-3 -7) scale(.625)"><path d="M39 141C12 125 43 103 55 120C72 144 32 160 21 133C10 102 66 86 43 45C23 62 45 110 50 157C53 181 27 180 29 166A6 6 0 1 1 34 173C42 178 50 171 47 157C39 106 26 74 44 58C49 86 7 99 17 133C30 168 81 140 57 115C40 98 18 130 39 141Z"/></g>';
    if (lead === 54)
      svg +=
        '<text x="36" y="61" font-size="24" font-family="Georgia" font-weight="bold">2<tspan x="36" dy="20">4</tspan></text>';
    svg += '<text x="5" y="20" font-size="12" font-weight="500" fill="#6c6960">' + num + '</text>';
    // Give shorter notes more space per beat, while keeping equal notes evenly spaced.
    const spacing = bar.map(([, len]) => Math.sqrt(len));
    const scale = (width - lead - 25) / (spacing.reduce((a, b) => a + b, 0) - spacing.at(-1) * 0.5);
    let offset = 0;
    const points = bar.map(([key], i) => {
      const x = lead + 16 + offset * scale;
      offset += spacing[i];
      return { x, y: 93 - keys.indexOf(key) * 5 };
    });
    let beam = 0;
    bar.forEach(([key, len], i) => {
      const { x, y } = points[i];
      if (len < 4 && tick % 4 === 0)
        beam = Math.min(...points.slice(i, i + 4 / len).map(p => p.y)) - (len === 1 ? 35 : 31);
      svg +=
        '<g class="symbol" transform="translate(' +
        x +
        ' 0)"><rect x="-10" y="9" width="20" height="96" rx="8"/>';
      if (!key)
        svg +=
          '<path fill="currentColor" d="M-5 44L5 56L0 63L6 71Q-7 66 0 80Q-13 68 2 68L-5 61L0 54Z"/>';
      else {
        const down = key >= 71 && len >= 4;
        const stem = down ? -5 : 5;
        const top = len < 4 ? beam : down ? y + 31 : y - 32;
        if (key === 60) svg += '<path d="M-10 93h20" stroke="currentColor"/>';
        svg +=
          '<ellipse cy="' +
          y +
          '" rx="6" ry="4" transform="rotate(-20 0 ' +
          y +
          ')" stroke="currentColor" stroke-width="1.7" fill="' +
          (len === 8 ? 'white' : 'currentColor') +
          '"/><path d="M' +
          stem +
          ' ' +
          y +
          'V' +
          top +
          '" stroke="currentColor" stroke-width="1.5"/>';
        if (len < 4 && tick % 4 === 0) {
          const span = points[i + 4 / len - 1].x - x;
          svg +=
            '<path stroke-width="4" stroke="currentColor" d="M5 ' +
            beam +
            'h' +
            span +
            (len === 1 ? 'M5 ' + (beam + 6) + 'h' + span : '') +
            '"/>';
        }
      }
      svg += '</g>';
      tick += len;
    });
    return svg;
  }
  function layoutSheet() {
    const sheet = $('sheet');
    if (!sheet.clientWidth || !sheet.children.length) return;
    const buttons = Array.from(sheet.children);
    const columns = sheet.clientWidth >= 580 ? 4 : 2;
    const pixels = sheet.clientWidth;
    const width = Math.max(pixels, columns * 148 + 54);
    sheet.style.setProperty('--line-height', (110 * pixels) / width + 'px');
    for (let row = 0; row < buttons.length; row += columns) {
      const lead = row === 0 ? 54 : 35;
      const line = buttons.slice(row, row + columns);
      const weights = line.map(btn => 3 + piece().bars[btn.dataset.bar - 1].length);
      const total = weights.reduce((a, b) => a + b, 0);
      let used = 0;
      line.forEach((btn, i) => {
        const prefix = i === 0 ? lead : 0;
        const share = ((width - lead) * weights[i]) / Math.max(total, columns * 4);
        const w = prefix + share;
        const left = Math.round((used * pixels) / width);
        btn.style.left = left + 'px';
        btn.style.width = Math.round(((used + w) * pixels) / width) - left + 'px';
        btn.style.top = 'calc(var(--line-height) * ' + row / columns + ')';
        used += w;
        const num = +btn.dataset.bar;
        const statuses = Array.from(btn.querySelectorAll('.symbol'), el =>
          el.getAttribute('class')
        );
        btn.innerHTML =
          '<svg viewBox="0 0 ' +
          w +
          ' 110" preserveAspectRatio="none" aria-hidden="true">' +
          notation(piece().bars[num - 1], w, prefix, num, row + i === buttons.length - 1) +
          '</svg>';
        btn.querySelectorAll('.symbol').forEach((el, k) => {
          if (statuses[k]) el.setAttribute('class', statuses[k]);
        });
      });
    }
    sheet.style.height = 'calc(var(--line-height) * ' + Math.ceil(buttons.length / columns) + ')';
  }
  new ResizeObserver(layoutSheet).observe($('sheet'));
  function render() {
    const order = selection();
    $('sheet').replaceChildren();
    for (const num of order) {
      const btn = document.createElement('button');
      btn.className = 'measure';
      btn.setAttribute('aria-label', 'Oefen maat ' + num);
      btn.onclick = () => choose(+$('piece').value, num);
      btn.dataset.bar = num;
      $('sheet').append(btn);
    }
    layoutSheet();
    $('progress').textContent =
      order.length + ' ' + (order.length === 1 ? 'maat' : 'maten') + ' · 2/4';
    $('timeline').value = 0;
  }
  function options() {
    const p = piece();
    for (const id of ['first', 'last']) {
      $(id).replaceChildren(...p.bars.map((_, i) => new Option(i + 1, i + 1)));
    }
    $('speed').replaceChildren(
      ...[0.5, 0.75, 1, 1.25].map(
        f => new Option(p.bpm * f + ' bpm' + (f === 1 ? ' · origineel' : ''), p.bpm * f)
      )
    );
    $('speed').value = p.bpm;
  }
  function refresh() {
    if (mode() === 'both' && $('piece').value !== '0') {
      $('piece').value = '0';
      options();
    }
    if (exam()) $('speed').value = piece().bpm;
    $('results').hidden = true;
    $('rangeTools').hidden = !part();
    $('voice').textContent = exam() ? 'Start proefexamen' : 'Start zingen';
    $('instructions').textContent = exam()
      ? (mode() === 'both'
          ? 'Beide stukken na elkaar, elk met twee tellen vooraf. '
          : 'Het hele stuk op origineel tempo. ') +
        'Zing zelfstandig. Je krijgt je uitslag na afloop.'
      : part()
        ? 'Kies één maat of een reeks. Met Herhalen krijg je voor elke zangpoging twee tellen vooraf.'
        : 'Luister eerst naar de piano of zing na twee tellen zelf. De markering volgt de muziek.';
    say('Gebruik een koptelefoon bij het zingen.');
    render();
    lock(false);
  }
  function choose(index, num) {
    if (+$('piece').value !== index) {
      $('piece').value = index;
      options();
    }
    $('mode').value = 'part';
    $('first').value = $('last').value = num;
    refresh();
    $('lesson').scrollIntoView({ block: 'start' });
  }
  $('piece').onchange = () => {
    options();
    refresh();
  };
  $('mode').onchange = refresh;
  $('first').onchange = () => {
    if (+$('last').value < +$('first').value) $('last').value = $('first').value;
    refresh();
  };
  $('last').onchange = () => {
    if (+$('first').value > +$('last').value) $('first').value = $('last').value;
    refresh();
  };
  for (const [id, delta] of [
    ['backBar', -1],
    ['nextBar', 1]
  ]) {
    $(id).onclick = () => {
      for (const key of ['first', 'last']) $(key).value = +$(key).value + delta;
      refresh();
    };
  }
  for (const id of ['pieces', 'dict', 'sing']) {
    $(id).addEventListener('click', () => {
      stop();
      const open = id === 'pieces';
      $('pieces').setAttribute('aria-pressed', String(open));
      $('random').hidden = $('hint').hidden = $('score').hidden = open;
      $('lesson').hidden = !open;
      if (open) {
        for (const other of ['dict', 'sing']) $(other).setAttribute('aria-pressed', 'false');
        refresh();
      }
    });
  }
  async function loadPiano() {
    const { nearestSample, sampleUrl } = window.PianoSamples;
    const samples = new Set(keys.map(k => nearestSample(k).name));
    await Promise.all(
      [...samples].map(async name => {
        if (buffers[name]) return;
        const response = await fetch(sampleUrl(name));
        if (!response.ok) throw Error('sample');
        buffers[name] = await audio.decodeAudioData(await response.arrayBuffer());
      })
    );
  }
  function schedule(key, start, duration) {
    const gain = audio.createGain();
    let node;
    if (key) {
      const sample = window.PianoSamples.nearestSample(key);
      node = audio.createBufferSource();
      node.buffer = buffers[sample.name];
      node.playbackRate.value = sample.playbackRate;
    } else {
      node = audio.createOscillator();
      node.frequency.value = 880;
    }
    const volume = key ? 0.75 : 0.11;
    gain.gain.setValueAtTime(volume, start);
    gain.gain.setValueAtTime(volume, start + duration * 0.8);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    node.connect(gain).connect(audio.destination);
    node.start(start);
    node.stop(start + duration);
    nodes.push(node);
  }
  function report(runs) {
    const panel = $('results');
    panel.replaceChildren();
    for (const { events, index } of runs) {
      const notes = events.filter(e => e.key),
        rests = events.filter(e => !e.key);
      const errors = [...new Set(events.filter(e => !passed(e)).map(e => e.bar))];
      const line = document.createElement('p');
      line.textContent =
        pieces[index].name +
        ' · ' +
        notes.filter(passed).length +
        ' / ' +
        notes.length +
        ' noten juist' +
        (rests.length
          ? ' · ' + rests.filter(passed).length + ' / ' + rests.length + ' rusten'
          : '');
      panel.append(line);
      if (errors.length) {
        panel.append('Oefen opnieuw ');
        for (const n of errors) {
          const btn = document.createElement('button');
          btn.textContent = 'Maat ' + n;
          btn.onclick = () => choose(index, n);
          panel.append(btn);
        }
      }
    }
    panel.hidden = false;
  }
  function run(id, analyser, runs, round) {
    const singing = !!analyser;
    const { events, duration, beat } = buildRun(piece(), selection(), bpm());
    const start = audio.currentTime + 0.12 + (singing ? 2 * beat : 0);
    const data = singing ? new Float32Array(analyser.fftSize) : null;
    nodes = [];
    if (singing) {
      schedule(0, start - 2 * beat, 0.075);
      schedule(0, start - beat, 0.075);
    } else for (const e of events) if (e.key) schedule(e.key, start + e.start, e.end - e.start);
    const symbols = $('sheet').getElementsByClassName('symbol');
    const bars = $('sheet').children;
    // Show the opening bar during the count-in, including after a jump back to the start.
    if (
      bars[0].getBoundingClientRect().top < $('transport').getBoundingClientRect().bottom ||
      bars[0].getBoundingClientRect().bottom > innerHeight
    )
      $('transport').scrollIntoView({ block: 'start' });
    let current = -1,
      lastSample = -1;
    const number = +$('piece').value;
    const prefix =
      mode() === 'both'
        ? 'Deel ' + (number + 1) + ' · '
        : part() && $('loop').checked
          ? 'Ronde ' + round + ' · '
          : '';
    function finishNote(i) {
      if (singing && !exam()) symbols[i].classList.add(passed(events[i]) ? 'hit' : 'missed');
    }
    function finish() {
      if (singing) runs.push({ events, index: number });
      if (mode() === 'both' && number === 0) {
        $('piece').value = '1';
        options();
        render();
        lock(true);
        run(id, analyser, runs, round);
        return;
      }
      if (part() && $('loop').checked) {
        const result = singing
          ? events.filter(passed).length + ' / ' + events.length + ' juist · '
          : '';
        render();
        lock(true);
        $('progress').textContent = result + 'Ronde ' + (round + 1);
        run(id, analyser, [], round + 1);
        return;
      }
      stop();
      $('timeline').value = 1;
      $('progress').textContent = 'Klaar';
      if (singing) {
        report(runs);
        say(
          runs.every(r => r.events.every(passed))
            ? 'Alles juist!'
            : 'Groen is juist. Klik hieronder op een gemiste maat om ze te oefenen.'
        );
        Array.from(symbols).forEach((s, i) =>
          s.classList.add(passed(events[i]) ? 'hit' : 'missed')
        );
        $('transport').scrollIntoView({ block: 'start' });
      } else say('Klaar om zelf te zingen?');
    }
    function update() {
      if (id !== version) return;
      const time = audio.currentTime - start;
      if (time >= duration) {
        if (current >= 0) finishNote(current);
        finish();
        return;
      }
      frame = requestAnimationFrame(update);
      if (time < 0) {
        say(
          singing
            ? piece().name +
                ' · Inzet over ' +
                Math.min(2, Math.ceil(-time / beat)) +
                (time < -beat ? ' tellen' : ' tel')
            : 'De piano begint…'
        );
        return;
      }
      $('timeline').value = time / duration;
      while (current < events.length - 1 && time >= events[current + 1].start) {
        if (current >= 0) {
          symbols[current].classList.remove('current');
          finishNote(current);
          bars[events[current].index].classList.remove('activeBar');
        }
        current++;
        const e = events[current],
          bar = bars[e.index];
        symbols[current].classList.add('current');
        bar.classList.add('activeBar');
        const rect = bar.getBoundingClientRect();
        if (
          rect.bottom > innerHeight - 8 ||
          rect.top < $('transport').getBoundingClientRect().bottom
        )
          bar.scrollIntoView({ block: 'center' });
        $('progress').textContent =
          prefix + 'Maat ' + e.bar + ' · ' + (e.index + 1) + ' / ' + bars.length;
        say(
          !singing
            ? 'Piano · ' + bpm() + ' bpm'
            : exam()
              ? 'Proefexamen bezig'
              : e.key
                ? 'Zing ' + names[keys.indexOf(e.key)]
                : 'Rust'
        );
      }
      const e = events[current];
      // Ignore the attack and release to avoid scoring the previous note or a breath.
      const fraction = (time - e.start) / (e.end - e.start);
      if (!singing || fraction < 0.22 || fraction > 0.92 || time - lastSample < 0.032) return;
      lastSample = time;
      analyser.getFloatTimeDomainData(data);
      const feedback = assessTone(
        e.key,
        pitch(data, audio.sampleRate),
        $('register').value === 'free'
      );
      e.samples++;
      if (feedback === 'Juist' || feedback === 'Stilte') e.hits++;
      if (!exam()) say((e.key ? names[keys.indexOf(e.key)] : 'Rust') + ' · ' + feedback);
    }
    frame = requestAnimationFrame(update);
  }
  async function start(singing) {
    if (busy) return;
    refresh();
    lock(true);
    const id = ++version;
    say(singing ? 'Microfoon verbinden…' : 'Piano laden…');
    try {
      audio ??= new AudioContext();
      await audio.resume();
      if (id !== version) return;
      let analyser = null;
      if (singing) {
        const input = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        });
        if (id !== version) {
          input.getTracks().forEach(t => t.stop());
          return;
        }
        stream = input;
        stream.getAudioTracks()[0].onended = () => {
          if (id === version) cancel('Microfoon losgekoppeld.');
        };
        analyser = audio.createAnalyser();
        analyser.fftSize = audio.sampleRate > 60000 ? 8192 : 4096;
        audio.createMediaStreamSource(stream).connect(analyser);
      } else await loadPiano();
      if (id === version) run(id, analyser, [], 1);
    } catch {
      if (id === version)
        cancel(
          singing
            ? 'Geen microfoon. Controleer je browsertoestemming en gebruik HTTPS of localhost.'
            : 'De pianoklanken konden niet laden. Open de app via localhost of HTTPS.'
        );
    }
  }
  function cancel(text) {
    stop();
    say(text);
    $('progress').textContent = 'Gestopt';
  }
  $('listen').onclick = () => start(false);
  $('voice').onclick = () => start(true);
  $('halt').onclick = () => cancel('Gestopt. Start opnieuw wanneer je klaar bent.');
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && busy) cancel('Gestopt omdat het tabblad verborgen is.');
  });
  window.addEventListener('pagehide', stop);
  options();
  if (location.hash === '#stukken') $('pieces').click();
}
if (document.getElementById('lesson')) startLesson();
