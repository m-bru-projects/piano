// Diatonic positions count from C0. One line or space is one step.
function midi(step) {
  return 12 + 12 * Math.floor(step / 7) + [0, 2, 4, 5, 7, 9, 11][step % 7];
}
function noteName(step) {
  return ['do', 're', 'mi', 'fa', 'sol', 'la', 'si'][step % 7] + Math.floor(step / 7);
}
// Normalized autocorrelation. Prefer the earliest strong peak to avoid subharmonics.
function pitch(data, rate) {
  const max = Math.min(Math.floor(rate / 70), Math.floor(data.length / 2));
  const size = data.length - max;
  let power = 0;
  for (let i = 0; i < size; i++) power += data[i] ** 2;
  if (power / size < 0.00004) return null;
  let a = 0,
    b = 0;
  for (let lag = Math.floor(rate / 1100); lag <= max; lag++) {
    let cross = 0,
      other = 0;
    for (let i = 0; i < size; i++) {
      const v = data[i + lag];
      cross += data[i] * v;
      other += v * v;
    }
    const c = (2 * cross) / (power + other);
    if (b > 0.88 && b > a && b >= c && a > 0) {
      const period = lag - 1 + (0.5 * (a - c)) / (a - 2 * b + c);
      return 69 + 12 * Math.log2(rate / (period * 440));
    }
    a = b;
    b = c;
  }
  return null;
}
function startTrainer() {
  const $ = id => document.getElementById(id);
  const staff = $('staff');
  let singing = false,
    bass = false,
    base,
    notes = [],
    answers = [],
    finished = false,
    cursor = 0;
  let audio,
    voices = [],
    stream,
    frame,
    request = 0,
    playing = 0;
  const scores = [
    { hits: 0, total: 0 },
    { hits: 0, total: 0 }
  ];
  function score(hits = 0, total = 0) {
    const s = scores[Number(singing)];
    s.hits += hits;
    s.total += total;
    $('score').textContent = 'Sessie · ' + s.hits + ' / ' + s.total + ' juist';
  }
  function message(title, detail = '', miss = false) {
    $('status').textContent = title;
    $('detail').textContent = detail;
    $('status').parentElement.classList.toggle('miss', miss);
  }
  function draw() {
    const n = notes.length;

    staff.style.minWidth = 84 + n * 26 + 'px';
    const width = staff.clientWidth || 600;
    staff.setAttribute('viewBox', '0 0 ' + width + ' 224');
    const gap = (width - 82) / n;
    const y = s => 144 - (s - base) * 8;
    const line = (x, x2, h) =>
      '<path d="M' + x + ' ' + h + 'H' + x2 + '" stroke="#494740" stroke-width="1.25"/>';
    let svg = '';
    for (let i = 0; i < 5; i++) svg += line(10, width - 10, 80 + i * 16);
    // The curl of the treble clef centres on G4, the bass dots straddle F3.
    svg += bass
      ? '<path d="M26 96C26 75 58 74 58 96Q58 119 23 132C56 112 56 82 40 82Q29 82 29 92A6 6 0 1 1 26 96Z"/><circle cx="65" cy="88" r="3"/><circle cx="65" cy="104" r="3"/>'
      : '<path d="M39 141C12 125 43 103 55 120C72 144 32 160 21 133C10 102 66 86 43 45C23 62 45 110 50 157C53 181 27 180 29 166A6 6 0 1 1 34 173C42 178 50 171 47 157C39 106 26 74 44 58C49 86 7 99 17 133C30 168 81 140 57 115C40 98 18 130 39 141Z"/>';
    notes.forEach((s, i) => {
      const x = 72 + gap * (i + 0.5);
      const active = !finished && i === answers.length;
      const step = singing ? s : answers[i];
      const color =
        finished || i < answers.length
          ? singing || step === s
            ? '#176855'
            : '#af372a'
          : active
            ? '#176855'
            : '#24221e';
      const highlight = Math.min(42, gap - 2);
      if (active)
        svg +=
          '<rect x="' +
          (x - highlight / 2) +
          '" y="46" width="' +
          highlight +
          '" height="132" rx="10" fill="#19856b" opacity=".10"/>';
      const head = (pos, c, dx = 0) => {
        const h = y(pos),
          cx = x + dx;
        if (h === 64 || h === 160) svg += line(cx - 15, cx + 15, h);
        svg +=
          '<ellipse cx="' +
          cx +
          '" cy="' +
          h +
          '" rx="10" ry="7" transform="rotate(-20 ' +
          cx +
          ' ' +
          h +
          ')" fill="' +
          c +
          '"/>';
      };
      if (finished && !singing && step !== s) {
        if (gap >= 50) head(step, color, -10);
        head(s, '#176855', gap >= 50 ? 10 : 0);
      } else if (step !== undefined) head(step, color);
      else if (active) head(cursor, '#17685566');

      svg +=
        '<text x="' +
        x +
        '" y="201" text-anchor="middle" fill="' +
        color +
        '" font-size="' +
        (gap < 36 ? 11 : 14) +
        '">' +
        (finished ? noteName(s) : i + 1) +
        '</text>';
    });
    staff.innerHTML = svg;
    $('check').disabled = finished || answers.length !== n;
    $('undo').disabled = finished || !answers.length;
    $('mic').disabled = finished;
  }
  function silence() {
    playing++;
    voices.forEach(v => v.stop());
    voices = [];
  }
  function stop() {
    request++;
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach(t => t.stop());
    stream = null;
    $('mic').textContent = 'Start microfoon';
  }
  function reset() {
    silence();
    stop();
    missed = false;
    finished = false;
    answers = [];
    bass = $('clef').value === 'f' || ($('clef').value === 'both' && !bass);
    base = bass ? 18 : 30;
    const range = Number($('range').value);
    const low = range === 13 ? base - 2 : bass ? 21 : 28;
    cursor = low;
    notes = [];
    while (notes.length < Number($('count').value)) {
      const s = low + Math.floor(Math.random() * range);
      if (s !== notes.at(-1)) notes.push(s);
    }
    $('dict').setAttribute('aria-pressed', String(!singing));
    $('sing').setAttribute('aria-pressed', String(singing));
    for (const id of ['check', 'undo']) $(id).hidden = singing;
    $('mic').hidden = $('octaves').hidden = !singing;
    $('play').textContent = singing ? '▶ Voorbeeld' : '▶ Luister';
    $('guide').textContent =
      (bass ? 'Fa-sleutel' : 'Sol-sleutel') +
      ' · ' +
      noteName(low) +
      ' – ' +
      noteName(low + range - 1) +
      ' · ' +
      (singing
        ? 'Zing van links naar rechts. Houd elke toon even vast.'
        : 'Luister en klik voor elke noot op een lijn of tussenruimte. De groene kolom schuift vanzelf op.');
    $('hint').textContent = singing
      ? 'Gebruik een koptelefoon en zing één toon tegelijk. Alleen toonhoogte telt. Je microfoon wordt lokaal verwerkt zonder opname.'
      : 'Alleen witte toetsen. De middelste do is do4. Je kunt ook de balk selecteren met Tab en daarna ↑, ↓ en Enter gebruiken.';
    staff.style.cursor = singing ? 'default' : 'crosshair';
    staff.tabIndex = singing ? -1 : 0;
    staff.parentElement.scrollLeft = 0;
    score();
    draw();
    message(
      singing ? 'Start de microfoon zodra je klaar bent.' : 'Druk op Luister om te beginnen.'
    );
  }
  function revealNext() {
    const box = staff.parentElement;
    if (staff.clientWidth > box.clientWidth)
      box.scrollLeft =
        72 +
        ((answers.length + 0.5) * (staff.clientWidth - 82)) / notes.length -
        box.clientWidth / 2;
  }
  function add(step) {
    if (singing || finished || answers.length === notes.length) return;
    cursor = step;
    answers.push(step);
    draw();
    revealNext();
    message(
      answers.length === notes.length
        ? 'Klaar om te controleren.'
        : answers.length + ' van ' + notes.length + ' ingevuld.'
    );
  }
  function position(e) {
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(staff.getScreenCTM().inverse());
    if (pt.x < 71 || pt.y < 58 || pt.y > 166) return null;
    return base + Math.round((144 - pt.y) / 8);
  }
  staff.onpointermove = e => {
    const s = position(e);
    if (!singing && s !== null && cursor !== s && !finished) {
      cursor = s;
      draw();
    }
  };
  staff.onclick = e => {
    const s = position(e);
    if (s !== null) add(s);
  };
  staff.onkeydown = e => {
    if (singing || finished || !['ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'Enter') return add(cursor);
    cursor = Math.max(base - 2, Math.min(base + 10, cursor + (e.key === 'ArrowUp' ? 1 : -1)));
    draw();
  };
  $('undo').onclick = () => {
    cursor = answers.pop();
    draw();
    revealNext();
    message('Laatste noot gewist.');
  };
  $('check').onclick = () => {
    finished = true;
    const hits = notes.filter((s, i) => answers[i] === s).length;
    score(hits, notes.length);
    draw();
    message(
      hits + ' van ' + notes.length + ' juist',
      hits === notes.length
        ? 'Alles juist!'
        : 'De juiste noten staan in groen. Rood markeert fouten. Jouw antwoord was ' +
            answers.map(noteName).join(' · ') +
            '.',
      hits !== notes.length
    );
  };
  async function sound() {
    audio ??= new AudioContext();
    await audio.resume();
  }
  async function play(seq) {
    if (singing) {
      stop();
      message(finished ? 'Voorbeeld' : 'Start de microfoon na het luisteren.');
    }
    silence();
    const id = playing;
    try {
      await sound();
      if (id !== playing) return;
      seq.forEach((s, i) => {
        const t = audio.currentTime + 0.04 + i * 0.85;
        const v = audio.createOscillator(),
          gain = audio.createGain();
        v.type = 'triangle';
        v.frequency.value = 440 * 2 ** ((midi(s) - 69) / 12);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.17, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.74);
        v.connect(gain).connect(audio.destination);
        v.start(t);
        v.stop(t + 0.75);
        voices.push(v);
      });
    } catch {
      message('Afspelen mislukt. Controleer je geluidsinstellingen.', '', true);
    }
  }
  $('play').onclick = () => play(notes);
  $('ref').onclick = () => play([28]);
  let missed = false;
  $('mic').onclick = async () => {
    if ($('mic').textContent !== 'Start microfoon') {
      stop();
      message('Gepauzeerd.');
      return;
    }
    silence();
    const id = ++request;
    $('mic').textContent = 'Annuleer';
    message('Geef de browser toegang tot je microfoon.');
    try {
      await sound();
      if (id !== request) return;
      const input = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      });
      if (id !== request) {
        input.getTracks().forEach(t => t.stop());
        return;
      }
      stream = input;
      stream.getAudioTracks()[0].onended = () => {
        if (id === request) {
          stop();
          message('Microfoon losgekoppeld.');
        }
      };
      const analyser = audio.createAnalyser();
      analyser.fftSize = audio.sampleRate > 60000 ? 8192 : 4096;
      audio.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      $('mic').textContent = 'Stop microfoon';
      let since = null,
        last = null,
        ready = 0,
        previous = 0;
      function listen(now) {
        if (id !== request) return;
        frame = requestAnimationFrame(listen);
        if (now < ready || now - previous < 45) return;
        previous = now;
        analyser.getFloatTimeDomainData(samples);
        const value = pitch(samples, audio.sampleRate);
        const i = answers.length;
        const title = 'Noot ' + (i + 1) + ' van ' + notes.length;
        if (value === null) {
          since = last = null;
          message(title, 'Ik luister…');
          return;
        }
        let diff = value - midi(notes[i]);
        if ($('oct').value === 'free') diff -= 12 * Math.round(diff / 12);
        const correct = Math.abs(diff) <= 0.45;
        const direction = correct ? 'Juist' : diff < 0 ? 'Te laag' : 'Te hoog';
        if (direction !== last) {
          since = now;
          last = direction;
        }
        const cents = Math.round(Math.abs(diff) * 100);
        message(
          title,
          direction + ' · ' + cents + ' cent afwijking' + (correct ? ' · Houd vast' : ''),
          !correct
        );
        if (!correct) {
          if (now - since >= 400) missed = true;
          return;
        }
        if (now - since < 320) return;
        answers.push(notes[i]);
        score(missed ? 0 : 1, 1);
        missed = false;
        ready = now + 300;
        since = last = null;
        finished = answers.length === notes.length;
        if (finished) {
          stop();
          message('Uitgezongen!', 'De reeks was ' + notes.map(noteName).join(' · ') + '.');
        } else message('Juist! Zing de volgende noot.');
        draw();
        revealNext();
      }
      frame = requestAnimationFrame(listen);
    } catch {
      if (id !== request) return;
      stop();
      message(
        'Geen microfoontoegang.',
        'Sta de microfoon toe in je browser en controleer je invoerapparaat. Gebruik HTTPS of localhost als het lokaal niet lukt.',
        true
      );
    }
  };
  $('dict').onclick = () => {
    $('random').hidden = false;
    singing = false;
    reset();
  };
  $('sing').onclick = () => {
    $('random').hidden = false;
    singing = true;
    reset();
  };
  $('pieces').addEventListener('click', () => {
    stop();
    silence();
    singing = false;
  });
  $('next').onclick = reset;
  document.querySelectorAll('#random select').forEach(el => (el.onchange = reset));
  window.addEventListener('resize', draw);
  window.addEventListener('pagehide', () => {
    stop();
    silence();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && singing && !finished) {
      stop();
      silence();
      message('Gepauzeerd.');
    }
  });
  reset();
}
if (document.getElementById('training')) startTrainer();
