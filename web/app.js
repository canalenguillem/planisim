/* PlaniSim · la pàgina: l'enunciat, la simulació cicle a cicle, la taula i els fitxers. */
(function () {
  'use strict';
  var P = window.Planificador, N = window.Narra;
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  var NOM_ALG = { FIFO: 'FIFO', SJF: 'SJF', SRT: 'SRT', RR: 'Round Robin' };
  var REGLES = {
    FIFO: [['Per ordre d\'arribada', 'Entra a la CPU el primer de la cua: el que fa més estona que hi espera.'],
           ['No expulsa', 'El que és a la CPU no la deixa fins que acaba la ràfega.'],
           ['Quan acaba la ràfega', 'Si encara li queda E/S, se\'n va a fer-la (W). Quan l\'acaba, torna al final de la cua.']],
    SJF: [['Primer el més curt', 'Quan la CPU queda lliure, entra el de la cua que necessita menys CPU (la ràfega que li toca).'],
          ['No expulsa', 'El que és a la CPU no la deixa fins que acaba la ràfega, encara que n\'arribi un de més curt.'],
          ['La cua, ordenada', 'De menys a més CPU. Si dos en necessiten igual, primer el que era abans a la cua.']],
    SRT: [['SJF, però expulsiu', 'Shortest Remaining Time: mana el que li queda a cada procés.'],
          ['Quan n\'entra un a la cua, compara', 'Un de nou o un que torna d\'E/S: el que necessita contra el que li queda al de la CPU.'],
          ['Si el que entra és més curt, expulsa', 'El que era a la CPU torna a la cua amb el que li quedava.'],
          ['CPU lliure: el que en té menys', 'Entra el de la cua a qui queden menys cicles.']],
    RR: [['Per torns', 'Entra el primer de la cua, com a FIFO, però només per uns quants cicles seguits: el quàntum.'],
         ['Si esgota el quàntum', 'Surt de la CPU i torna al final de la cua, encara que no hagi acabat.'],
         ['Si acaba abans', 'Si acaba la ràfega abans del quàntum, la CPU passa al següent de seguida.']]
  };
  var CLAU_ESBORRANY = 'planisim-esborrany';

  var doc = nou(), fitxer = null, canvis = false, servidor = false, carpeta = '';
  var sim = null, simClau = null, k = 0, rellotge = null, filaTriada = null;
  var cel = [];             // cel[j] = les caselles de la columna del cicle j (1..N)
  var fitxes = {};

  function nou() {
    return { format: 'planisim', versio: 1, titol: '', algorisme: 'FIFO', quantum: 2,
             processos: [{ nom: 'A', arribada: 1, rafegues: [3] }, { nom: 'B', arribada: 2, rafegues: [2] }] };
  }

  // ================================================================ avisos i finestres
  var tempsAvis = null;
  function avis(text, error) {
    var a = $('avis');
    a.textContent = text;
    a.className = 'avis' + (error ? ' error' : '');
    a.hidden = false;
    clearTimeout(tempsAvis);
    tempsAvis = setTimeout(function () { a.hidden = true; }, error ? 6000 : 3500);
  }

  function finestra(titol, cos, botons) {
    // botons: [{text, primari, accio}] · accio retorna false per no tancar
    $('m-titol').textContent = titol;
    var c = $('m-cos');
    c.innerHTML = '';
    if (typeof cos === 'string') c.appendChild(el('p', '', cos)); else c.appendChild(cos);
    var b = $('m-botons');
    b.innerHTML = '';
    botons.forEach(function (x) {
      var bt = el('button', x.primari ? 'primari' : 'secundari', x.text);
      bt.onclick = function () { if (!x.accio || x.accio() !== false) tanca(); };
      b.appendChild(bt);
    });
    $('modal').hidden = false;
    var primer = c.querySelector('input') || b.querySelector('.primari') || b.querySelector('button');
    if (primer) setTimeout(function () { primer.focus(); if (primer.select) primer.select(); }, 30);
  }
  function tanca() { $('modal').hidden = true; }
  $('modal').addEventListener('click', function (e) { if (e.target === $('modal')) tanca(); });

  function siCanvis(seguir) {
    if (!canvis) return seguir();
    finestra('Hi ha canvis sense desar', 'Si continues, es perdran els canvis de la simulació que tens oberta.',
      [{ text: 'Cancel·la' }, { text: 'Continua igualment', primari: true, accio: seguir }]);
  }

  // ================================================================ l'enunciat
  function marcaCanvi() {
    canvis = true;
    estatFitxer();
    desaEsborrany();
  }

  function estatFitxer() {
    var e = $('estat-fitxer');
    e.innerHTML = '';
    if (fitxer) { e.appendChild(document.createTextNode('simulacions/')); e.appendChild(el('b', '', fitxer)); }
    else e.appendChild(document.createTextNode('Sense desar'));
    if (canvis && fitxer) e.appendChild(el('span', 'canvis', ' · canvis sense desar'));
    document.title = (fitxer ? fitxer + ' · ' : '') + 'PlaniSim';
  }

  function pintaAlgorisme() {
    document.querySelectorAll('#algorismes button').forEach(function (b) {
      b.setAttribute('aria-checked', b.dataset.alg === doc.algorisme ? 'true' : 'false');
    });
    $('c-quantum').hidden = doc.algorisme !== 'RR';
    var ol = $('regles');
    ol.innerHTML = '';
    REGLES[doc.algorisme].forEach(function (r) {
      var li = el('li');
      li.appendChild(el('b', '', r[0]));
      li.appendChild(document.createTextNode(r[1]));
      ol.appendChild(li);
    });
  }

  function entrada(valor, min, max, alCanviar, etiqueta) {
    var i = el('input');
    i.type = 'number';
    i.min = min; i.max = max; i.step = 1;
    i.value = valor;
    if (etiqueta) i.setAttribute('aria-label', etiqueta);
    i.addEventListener('input', function () { alCanviar(i.value); marcaCanvi(); comprova(); });
    return i;
  }

  function pintaProcessos() {
    var tb = $('processos');
    tb.innerHTML = '';
    doc.processos.forEach(function (p, ip) {
      var tr = el('tr');
      var tdN = el('td'), iN = el('input', 'nom');
      iN.type = 'text'; iN.maxLength = 3; iN.value = p.nom; iN.setAttribute('aria-label', 'Nom del procés');
      iN.addEventListener('input', function () {
        iN.value = iN.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
        p.nom = iN.value; marcaCanvi(); comprova();
      });
      tdN.appendChild(iN);
      var tdA = el('td');
      tdA.appendChild(entrada(p.arribada, 1, 200, function (v) { p.arribada = v; }, 'Arribada de ' + p.nom));
      var tdR = el('td'), raf = el('div', 'rafegues');
      p.rafegues.forEach(function (v, ir) {
        var x = el('div', 'xip ' + (ir % 2 ? 'es' : 'cpu'));
        x.appendChild(entrada(v, 1, 99, function (nv) { p.rafegues[ir] = nv; }, (ir % 2 ? 'E/S ' : 'CPU ') + (ir + 1) + ' de ' + p.nom));
        x.appendChild(el('span', '', ir % 2 ? 'E/S' : 'CPU'));
        raf.appendChild(x);
      });
      var mm = el('div', 'mes-menys');
      var mes = el('button', '', '+ E/S i CPU');
      mes.title = 'Afegeix una ràfega d\'E/S i una de CPU';
      mes.onclick = function () { p.rafegues.push(2, 1); marcaCanvi(); pintaProcessos(); comprova(); };
      mm.appendChild(mes);
      if (p.rafegues.length > 1) {
        var menys = el('button', '', '− les dues últimes');
        menys.onclick = function () { p.rafegues.splice(-2, 2); marcaCanvi(); pintaProcessos(); comprova(); };
        mm.appendChild(menys);
      }
      raf.appendChild(mm);
      tdR.appendChild(raf);
      var tdE = el('td');
      if (doc.processos.length > 1) {
        var esb = el('button', 'esborra', 'Esborra');
        esb.title = 'Esborra el procés ' + p.nom;
        esb.onclick = function () { doc.processos.splice(ip, 1); marcaCanvi(); pintaProcessos(); comprova(); };
        tdE.appendChild(esb);
      }
      tr.appendChild(tdN); tr.appendChild(tdA); tr.appendChild(tdR); tr.appendChild(tdE);
      tb.appendChild(tr);
    });
    $('b-afegeix').disabled = doc.processos.length >= 26;
  }

  function pintaEnunciat() {
    $('i-titol').value = doc.titol || '';
    $('i-quantum').value = doc.quantum;
    pintaAlgorisme();
    pintaProcessos();
    comprova();
  }

  function enter(v) { return typeof v === 'number' ? v : /^\s*\d+\s*$/.test(String(v)) ? parseInt(v, 10) : NaN; }

  // les mateixes comprovacions que fa el servidor abans de desar
  function errorsDe(d) {
    var e = [];
    if (['FIFO', 'SJF', 'SRT', 'RR'].indexOf(d.algorisme) < 0) e.push('Tria un algorisme.');
    var q = enter(d.quantum);
    if (d.algorisme === 'RR' && !(q >= 1 && q <= 50)) e.push('El quàntum ha de ser un nombre entre 1 i 50.');
    if (!Array.isArray(d.processos) || !d.processos.length) { e.push('Hi ha d\'haver almenys un procés.'); return e; }
    if (d.processos.length > 26) e.push('Com a molt, 26 processos.');
    var vistos = {};
    d.processos.forEach(function (p, i) {
      var nom = String(p.nom || '');
      if (!/^[A-Za-z0-9]{1,3}$/.test(nom)) e.push('El procés ' + (i + 1) + ' necessita un nom (fins a 3 lletres o xifres).');
      else if (vistos[nom]) e.push('Hi ha dos processos que es diuen ' + nom + '.');
      vistos[nom] = true;
      var a = enter(p.arribada);
      if (!(a >= 1 && a <= 200)) e.push('L\'arribada de ' + (nom || 'un procés') + ' ha de ser un nombre entre 1 i 200.');
      if (!Array.isArray(p.rafegues) || p.rafegues.length % 2 !== 1) e.push('Les ràfegues de ' + nom + ' han de ser CPU, E/S, CPU..., i acabar amb CPU.');
      else p.rafegues.forEach(function (r) {
        var x = enter(r);
        if (!(x >= 1 && x <= 99)) e.push('Les ràfegues de ' + (nom || 'un procés') + ' han de ser nombres entre 1 i 99.');
      });
    });
    return e.filter(function (x, i) { return e.indexOf(x) === i; });
  }

  function comprova() {
    var e = errorsDe(doc);
    var ul = $('errors');
    ul.innerHTML = '';
    e.forEach(function (t) { ul.appendChild(el('li', '', t)); });
    document.querySelectorAll('#processos input').forEach(function (i) {
      var ok = i.type === 'text' ? /^[A-Z0-9]{1,3}$/.test(i.value)
        : (enter(i.value) >= +i.min && enter(i.value) <= +i.max);
      i.classList.toggle('malament', !ok);
    });
    var iq = $('i-quantum');
    iq.classList.toggle('malament', doc.algorisme === 'RR' && !(enter(iq.value) >= 1 && enter(iq.value) <= 50));
    return e;
  }

  function net(d) {
    // la simulació tal com es desa: nombres de veritat i res més
    return { format: 'planisim', versio: 1, titol: String(d.titol || '').slice(0, 80), algorisme: d.algorisme,
             quantum: enter(d.quantum) || 2,
             processos: d.processos.map(function (p) {
               return { nom: String(p.nom), arribada: enter(p.arribada), rafegues: p.rafegues.map(enter) };
             }) };
  }

  // ================================================================ la simulació
  function simula() {
    var e = comprova();
    if (e.length) { mostra('enunciat'); avis('Revisa l\'enunciat: ' + e[0], true); return false; }
    var d = net(doc), clau = JSON.stringify([d.algorisme, d.quantum, d.processos]);
    if (sim && clau === simClau) return true;
    try {
      sim = P.simula(d.processos, d.algorisme, d.quantum);
    } catch (err) {
      sim = null;
      mostra('enunciat');
      avis(err.message, true);
      return false;
    }
    simClau = clau;
    filaTriada = null;
    construeixGraella();
    construeixFitxes();
    construeixTemps();
    construeixCompara(d);
    var t = d.titol || 'Simulació';
    $('s-titol').textContent = t;
    var sub = $('s-sub');
    sub.innerHTML = '';
    sub.appendChild(el('b', '', NOM_ALG[d.algorisme]));
    sub.appendChild(document.createTextNode((d.algorisme === 'RR' ? ' · quàntum ' + d.quantum : '') + ' · ' +
      d.processos.length + ' processos · ' + sim.N + ' cicles'));
    $('c-barra').max = sim.N;
    posa(0);
    return true;
  }

  function construeixGraella() {
    var t = $('graella'), ambEs = sim.procs.some(function (p) { return p.rafegues.length > 1; });
    t.innerHTML = '';
    cel = [];
    for (var j = 0; j <= sim.N; j++) cel.push([]);
    var th = el('thead'), tr = el('tr');
    tr.appendChild(el('th', 'nom'));
    tr.appendChild(el('th', 'dada', 'ARR.'));
    tr.appendChild(el('th', 'dada', ambEs ? 'CPU · E/S' : 'CPU'));
    tr.appendChild(el('th', 'espai'));
    for (j = 1; j <= sim.N; j++) { var h = el('th', '', String(j)); cel[j].push(h); tr.appendChild(h); }
    th.appendChild(tr);
    t.appendChild(th);
    var tb = el('tbody');
    sim.procs.forEach(function (p) {
      var r = el('tr');
      r.dataset.nom = p.nom;
      r.appendChild(el('th', 'nom', p.nom));
      r.appendChild(el('td', 'dada', String(p.arribada)));
      r.appendChild(el('td', 'dada', p.rafegues.join(' · ')));
      r.appendChild(el('td', 'espai'));
      sim.graella[p.nom].forEach(function (c, i) {
        var td = el('td');
        td.dataset.k = i + 1;
        if (c) td.appendChild(el('div', 'cel c-' + c, c));
        cel[i + 1].push(td);
        r.appendChild(td);
      });
      tb.appendChild(r);
    });
    var files = Math.max(1, Math.max.apply(null, sim.cues.map(function (c) { return c.length; })));
    for (var f = 0; f < files; f++) {
      var rq = el('tr', 'cua' + (f === 0 ? ' primera-cua' : ''));
      rq.appendChild(el('th', 'nom', f === 0 ? 'Cua' : ''));
      rq.appendChild(el('td', 'dada'));
      rq.appendChild(el('td', 'dada'));
      rq.appendChild(el('td', 'espai'));
      sim.cues.forEach(function (c, i) {
        var td = el('td');
        if (c[f]) td.appendChild(el('div', 'cel c-Q', c[f]));
        cel[i + 1].push(td);
        rq.appendChild(td);
      });
      tb.appendChild(rq);
    }
    t.appendChild(tb);
  }

  function pintaGraella() {
    for (var j = 1; j <= sim.N; j++) {
      cel[j].forEach(function (c) {
        c.classList.toggle('futur', j > k);
        c.classList.toggle('actual', j === k);
      });
    }
    // les caselles d'espera de la fila triada, si ja ha acabat
    document.querySelectorAll('#graella .marca-espera').forEach(function (c) { c.classList.remove('marca-espera'); });
    document.querySelectorAll('#graella tr.fila-marca').forEach(function (c) { c.classList.remove('fila-marca'); });
    if (filaTriada && sim.taula[filaTriada].fi <= k) {
      var t = sim.taula[filaTriada];
      var tr = document.querySelector('#graella tbody tr[data-nom="' + filaTriada + '"]');
      tr.classList.add('fila-marca');
      tr.querySelectorAll('td[data-k]').forEach(function (td) {
        var kk = +td.dataset.k;
        if (kk >= t.arribada && kk <= t.fi && !td.firstChild) td.classList.add('marca-espera');
      });
    }
    // que el cicle actual es vegi
    var sc = $('graella-scroll');
    if (k >= 1 && sc.scrollWidth > sc.clientWidth) {
      var c = cel[k][0], esq = c.offsetLeft, dre = esq + c.offsetWidth;
      if (dre > sc.scrollLeft + sc.clientWidth - 40 || esq < sc.scrollLeft + 160) sc.scrollLeft = Math.max(0, esq - sc.clientWidth / 2);
    } else if (k === 0) sc.scrollLeft = 0;
  }

  // ---------------------------------------------------------------- la franja: cua, CPU, E/S i acabats
  function construeixFitxes() {
    var cont = $('fitxes');
    cont.innerHTML = '';
    fitxes = {};
    sim.procs.forEach(function (p) {
      var f = el('div', 'fitxa f-arribar');
      f.appendChild(el('span', 'lletra', p.nom));
      f.appendChild(el('span', 'resta'));
      f.appendChild(el('span', 'arr'));
      f.style.transition = 'none';
      cont.appendChild(f);
      fitxes[p.nom] = f;
    });
  }

  var MIDES = { X: 66, F: 66, W: 52, cua: 52, fet: 40, arribar: 44 };

  function pintaFranja() {
    var franja = $('franja'), base = franja.getBoundingClientRect();
    var est = k ? sim.estats[k - 1] : null;
    var zones = { arribar: [], cua: [], cpu: [], es: [], fets: [] };
    if (!est) sim.noms.forEach(function (n) { zones.arribar.push({ nom: n, tipus: 'arribar' }); });
    else {
      est.perArribar.forEach(function (n) { zones.arribar.push({ nom: n, tipus: 'arribar' }); });
      est.cua.forEach(function (n) { zones.cua.push({ nom: n, tipus: 'cua', resta: est.queda[n] }); });
      if (est.cpu !== null) zones.cpu.push({ nom: est.cpu, tipus: sim.graella[est.cpu][k - 1], resta: est.queda[est.cpu] });
      est.es.forEach(function (e) { zones.es.push({ nom: e.nom, tipus: 'W', resta: e.queda }); });
      est.acabats.forEach(function (n) { zones.fets.push({ nom: n, tipus: 'fet' }); });
    }
    Object.keys(zones).forEach(function (z) {
      var zona = franja.querySelector('[data-zona="' + z + '"]').getBoundingClientRect();
      var llista = zones[z], n = llista.length;
      if (!n) return;
      var mida = MIDES[llista[0].tipus] || 52;
      var x0 = zona.left - base.left + 12, ample = zona.width - 24;
      var y0 = zona.top - base.top + 30, alt = zona.height - 38;
      var pas = mida + 12, perFila = n, files = 1;
      if (n * pas - 12 > ample) { files = 2; perFila = Math.ceil(n / 2); }
      if (perFila > 1 && perFila * pas - 12 > ample) pas = (ample - mida) / (perFila - 1);
      var altFiles = files * mida + (files - 1) * 10;
      var ytop = y0 + Math.max(0, (alt - altFiles) / 2) - (z === 'arribar' ? 6 : 0);
      var ampleFila = (Math.min(perFila, n) - 1) * pas + mida;
      var xini = z === 'cpu' ? x0 + (ample - mida) / 2 : x0;
      llista.forEach(function (it, i) {
        var fila = Math.floor(i / perFila), col = i % perFila, x;
        if (z === 'cua') x = x0 + ample - mida - col * pas;   // el primer, a la dreta, al costat de la CPU
        else x = xini + col * pas;
        if (z === 'cpu' && n === 1) x = x0 + (ample - mida) / 2;
        var y = ytop + fila * (mida + 10);
        var f = fitxes[it.nom];
        f.className = 'fitxa f-' + (it.tipus === 'cua' ? 'cua' : it.tipus);
        f.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
        var r = f.querySelector('.resta');
        r.textContent = it.resta === undefined ? '' : String(it.resta);
        r.hidden = it.resta === undefined;
        r.title = it.tipus === 'W' ? 'cicles d\'E/S que li queden' : 'cicles de CPU que li queden d\'aquesta ràfega';
        var a = f.querySelector('.arr');
        a.textContent = it.tipus === 'arribar' ? 'arriba al ' + sim.procs.filter(function (p) { return p.nom === it.nom; })[0].arribada : '';
        void ampleFila;
      });
    });
    // la primera vegada, sense animació
    requestAnimationFrame(function () {
      Object.keys(fitxes).forEach(function (n) { fitxes[n].style.transition = ''; });
    });
  }

  // ---------------------------------------------------------------- la taula de temps i la comparació
  var COLS = [['arribada', 'Arribada', 'fixa'], ['cpu', 'CPU', 'fixa'], ['es', 'E/S', 'fixa'], ['inici', 'Inici'], ['fi', 'Fi'],
              ['resposta', 'Resposta'], ['servei', 'Servei'], ['espera', 'Espera']];
  function cols() {
    var ambEs = sim.procs.some(function (p) { return p.rafegues.length > 1; });
    return COLS.filter(function (c) { return ambEs || c[0] !== 'es'; });
  }

  function construeixTemps() {
    var t = $('temps');
    t.innerHTML = '';
    var th = el('thead'), tr = el('tr');
    tr.appendChild(el('th', '', 'Procés'));
    cols().forEach(function (c) { tr.appendChild(el('th', '', c[1])); });
    th.appendChild(tr);
    t.appendChild(th);
    var tb = el('tbody');
    sim.noms.forEach(function (n) {
      var r = el('tr');
      r.dataset.nom = n;
      r.tabIndex = 0;
      r.appendChild(el('td', 'nom', n));
      cols().forEach(function (c) { var td = el('td', 'val' + (c[2] ? ' fixa' : '')); td.dataset.c = c[0]; r.appendChild(td); });
      r.onclick = function () { triaFila(n); };
      r.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); triaFila(n); } };
      tb.appendChild(r);
    });
    t.appendChild(tb);
    var tf = el('tfoot'), rf = el('tr');
    rf.appendChild(el('td', '', ''));
    cols().forEach(function (c, i) {
      var td = el('td', ['resposta', 'servei', 'espera'].indexOf(c[0]) >= 0 ? 'val' : '');
      td.dataset.c = c[0];
      if (c[0] === 'fi') td.textContent = 'Mitjana';
      rf.appendChild(td);
      void i;
    });
    tf.appendChild(rf);
    t.appendChild(tf);
    $('explica-fila').textContent = '';
  }

  function triaFila(n) {
    filaTriada = filaTriada === n ? null : n;
    pintaTemps();
    pintaGraella();
  }

  function pintaTemps() {
    var m = k === sim.N ? P.mitjanes(sim.taula) : null;
    document.querySelectorAll('#temps tbody tr').forEach(function (r) {
      var n = r.dataset.nom, t = sim.taula[n], fet = t.fi <= k;
      r.querySelectorAll('td[data-c]').forEach(function (td) {
        var c = td.dataset.c;
        td.textContent = (fet || ['arribada', 'cpu', 'es'].indexOf(c) >= 0) ? String(t[c]) : '';
      });
      r.classList.toggle('triada', n === filaTriada);
    });
    document.querySelectorAll('#temps tfoot td[data-c]').forEach(function (td) {
      var c = td.dataset.c;
      if (['resposta', 'servei', 'espera'].indexOf(c) >= 0) td.textContent = m ? m[c] : '';
    });
    var ex = $('explica-fila');
    if (filaTriada && sim.taula[filaTriada].fi <= k) ex.textContent = N.explicaFila(sim, filaTriada);
    else if (filaTriada) ex.textContent = 'El procés ' + filaTriada + ' encara no ha acabat: avança fins a la seva F.';
    else ex.textContent = '';
  }

  var comparacio = [];
  function construeixCompara(d) {
    var q = d.algorisme === 'RR' ? d.quantum : 2;
    comparacio = [['FIFO', null], ['SJF', null], ['SRT', null], ['RR', q]].map(function (a) {
      try {
        var s = a[0] === d.algorisme && (a[0] !== 'RR' || a[1] === d.quantum) ? sim : P.simula(d.processos, a[0], a[1]);
        return { alg: a[0], q: a[1], m: P.mitjanes(s.taula), aquest: s === sim };
      } catch (e) { return null; }
    }).filter(Boolean);
    var t = $('compara');
    t.innerHTML = '';
    var th = el('thead'), tr = el('tr');
    ['Algorisme', 'Resposta', 'Servei', 'Espera'].forEach(function (x) { tr.appendChild(el('th', '', x)); });
    th.appendChild(tr);
    t.appendChild(th);
    var tb = el('tbody');
    var num = function (s) { return parseFloat(String(s).replace(',', '.')); };
    var millor = {};
    ['resposta', 'servei', 'espera'].forEach(function (c) {
      millor[c] = Math.min.apply(null, comparacio.map(function (x) { return num(x.m[c]); }));
    });
    comparacio.forEach(function (x) {
      var r = el('tr', x.aquest ? 'aquest' : '');
      r.appendChild(el('td', 'alg', x.alg === 'RR' ? 'Round Robin (q = ' + x.q + ')' : x.alg));
      ['resposta', 'servei', 'espera'].forEach(function (c) {
        var td = el('td', num(x.m[c]) === millor[c] ? 'millor' : '');
        td.dataset.v = x.m[c];
        r.appendChild(td);
      });
      tb.appendChild(r);
    });
    t.appendChild(tb);
  }

  function pintaCompara() {
    var fi = k === sim.N;
    document.querySelectorAll('#compara td[data-v]').forEach(function (td) {
      td.textContent = fi ? td.dataset.v : '·';
      td.classList.toggle('amaga-millor', !fi);
    });
    document.querySelectorAll('#compara td.millor').forEach(function (td) { td.style.color = fi ? '' : 'inherit'; });
  }

  // ---------------------------------------------------------------- l'explicació i els controls
  function pintaExplicacio() {
    if (k === 0) {
      $('e-titol').textContent = 'Abans de començar';
      $('e-text').textContent = sim.noms.length + ' processos esperen per arribar. Prem ▶ per reproduir-ho, o ▶| (o la fletxa →) per avançar cicle a cicle.';
    } else {
      $('e-titol').textContent = 'Cicle ' + k;
      $('e-text').textContent = N.narra(sim, k);
    }
  }

  function posa(nk) {
    k = Math.max(0, Math.min(sim.N, nk));
    $('c-barra').value = k;
    $('c-cicle').textContent = 'cicle ' + k + ' de ' + sim.N;
    $('c-inici').disabled = $('c-enrere').disabled = k === 0;
    $('c-endavant').disabled = $('c-final').disabled = k === sim.N;
    pintaGraella();
    pintaFranja();
    pintaExplicacio();
    pintaTemps();
    pintaCompara();
    if (k === sim.N) para();
  }

  function para() {
    clearInterval(rellotge);
    rellotge = null;
    $('c-play').textContent = '▶';
    $('c-play').setAttribute('aria-label', 'Reprodueix');
  }
  function reprodueix() {
    if (rellotge) return para();
    if (k === sim.N) posa(0);
    $('c-play').textContent = '⏸';
    $('c-play').setAttribute('aria-label', 'Pausa');
    posa(k + 1);
    rellotge = setInterval(function () { posa(k + 1); }, +$('c-vel').value);
  }

  $('c-inici').onclick = function () { para(); posa(0); };
  $('c-enrere').onclick = function () { para(); posa(k - 1); };
  $('c-endavant').onclick = function () { para(); posa(k + 1); };
  $('c-final').onclick = function () { para(); posa(sim.N); };
  $('c-play').onclick = reprodueix;
  $('c-barra').oninput = function () { para(); posa(+this.value); };
  $('c-vel').onchange = function () { if (rellotge) { para(); reprodueix(); } };
  window.addEventListener('resize', function () { if (sim && !$('v-simulacio').hidden) pintaFranja(); });

  // ================================================================ les pestanyes
  function mostra(v) {
    var sim_ = v === 'simulacio';
    $('v-enunciat').hidden = sim_;
    $('v-simulacio').hidden = !sim_;
    $('t-enunciat').setAttribute('aria-selected', String(!sim_));
    $('t-simulacio').setAttribute('aria-selected', String(sim_));
    if (sim_) pintaFranja(); else para();
  }
  $('t-enunciat').onclick = function () { mostra('enunciat'); };
  $('t-simulacio').onclick = function () { if (simula()) mostra('simulacio'); };
  $('b-simula').onclick = function () { if (simula()) { mostra('simulacio'); posa(0); } };

  document.querySelectorAll('#algorismes button').forEach(function (b) {
    b.onclick = function () { doc.algorisme = b.dataset.alg; pintaAlgorisme(); marcaCanvi(); comprova(); };
  });
  $('i-titol').addEventListener('input', function () { doc.titol = this.value; marcaCanvi(); });
  $('i-quantum').addEventListener('input', function () { doc.quantum = this.value; marcaCanvi(); comprova(); });
  $('b-afegeix').onclick = function () {
    var usats = doc.processos.map(function (p) { return p.nom; }), nom = 'A';
    for (var i = 0; i < 26; i++) { nom = String.fromCharCode(65 + i); if (usats.indexOf(nom) < 0) break; }
    var ult = doc.processos[doc.processos.length - 1];
    doc.processos.push({ nom: nom, arribada: ult ? Math.min(200, (enter(ult.arribada) || 1) + 1) : 1, rafegues: [2] });
    marcaCanvi(); pintaProcessos(); comprova();
    var ins = document.querySelectorAll('#processos tr:last-child input');
    if (ins[1]) ins[1].focus();
  };

  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (servidor) desa(); return; }
    if (!$('modal').hidden) { if (e.key === 'Escape') tanca(); return; }
    if ($('v-simulacio').hidden || !sim) return;
    var t = e.target.tagName;
    if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA') return;
    if (e.key === 'ArrowRight') { para(); posa(k + 1); }
    else if (e.key === 'ArrowLeft') { para(); posa(k - 1); }
    else if (e.key === 'Home') { para(); posa(0); }
    else if (e.key === 'End') { para(); posa(sim.N); }
    else if (e.key === ' ' && t !== 'BUTTON') reprodueix();
    else return;
    e.preventDefault();
  });

  // ================================================================ els fitxers
  function carrega(d, nomFitxer) {
    doc = { format: 'planisim', versio: 1, titol: d.titol || '', algorisme: d.algorisme, quantum: d.quantum || 2,
            processos: d.processos.map(function (p) { return { nom: p.nom, arribada: p.arribada, rafegues: p.rafegues.slice() }; }) };
    fitxer = nomFitxer;
    canvis = false;
    sim = null;
    para();
    pintaEnunciat();
    estatFitxer();
    desaEsborrany();
    if (simula()) mostra('simulacio');
  }

  function nomPerDefecte() {
    var t = (doc.titol || '').replace(/[^\w .\-À-ɏ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
    return (t || 'simulacio');
  }

  function crida(metode, url, cos) {
    return fetch(url, { method: metode, headers: cos ? { 'Content-Type': 'application/json' } : {}, body: cos ? JSON.stringify(cos) : undefined })
      .then(function (r) { return r.json().then(function (j) { j._codi = r.status; return j; }); });
  }

  function envia(nom, sobreescriu) {
    var e = errorsDe(doc);
    if (e.length) { avis('No es pot desar: ' + e[0], true); mostra('enunciat'); return; }
    crida('POST', '/api/desa', { fitxer: nom, dades: net(doc), sobreescriu: sobreescriu }).then(function (r) {
      if (r._codi === 200) {
        fitxer = r.fitxer;
        canvis = false;
        estatFitxer();
        desaEsborrany();
        avis('Desat a ' + r.cami);
      } else if (r._codi === 409) {
        finestra('Ja existeix', r.error + ' El vols substituir?',
          [{ text: 'Cancel·la' }, { text: 'Substitueix-lo', primari: true, accio: function () { envia(nom, true); } }]);
      } else avis(r.error || 'No s\'ha pogut desar.', true);
    }).catch(function () { avis('No hi ha connexió amb el servidor. L\'has aturat? Torna a engegar ./planisim.sh', true); });
  }

  function desa() { if (fitxer) envia(fitxer, true); else desaCom(); }

  function desaCom() {
    var cos = el('div');
    cos.appendChild(el('p', '', 'Es desarà a la carpeta:'));
    cos.appendChild(el('p', 'cami', carpeta));
    var i = el('input');
    i.type = 'text';
    i.value = fitxer ? fitxer.replace(/\.json$/, '') : nomPerDefecte();
    i.setAttribute('aria-label', 'Nom del fitxer');
    var fila = el('label', 'camp', 'Nom del fitxer (sense .json)');
    fila.appendChild(i);
    cos.appendChild(fila);
    var ok = function () {
      var v = i.value.trim().replace(/\.json$/i, '');
      if (!/^[\wÀ-ɏ][\w .\-À-ɏ]{0,60}$/.test(v)) { avis('Fes servir lletres, xifres, espais, guions i punts.', true); return false; }
      tanca();
      envia(v + '.json', false);
      return false;
    };
    i.onkeydown = function (e) { if (e.key === 'Enter') ok(); };
    finestra('Desa la simulació', cos, [{ text: 'Cancel·la' }, { text: 'Desa', primari: true, accio: ok }]);
  }

  function obre() {
    crida('GET', '/api/llista').then(function (r) {
      var cos = el('div');
      [['simulacions', 'Les teves simulacions', 'Encara no n\'has desat cap.'], ['exemples', 'Exemples de les diapositives', '']].forEach(function (g) {
        cos.appendChild(el('h3', '', g[1]));
        var ul = el('ul', 'llista-fitxers');
        if (!r[g[0]].length && g[2]) cos.appendChild(el('p', 'ajuda', g[2]));
        r[g[0]].forEach(function (f) {
          var li = el('li'), b = el('button');
          b.appendChild(el('span', '', f.titol));
          b.appendChild(el('span', 'meta', f.error ? '⚠ ' + f.error
            : (f.algorisme === 'RR' ? 'RR q=' + f.quantum : f.algorisme) + ' · ' + f.processos + ' proc. · ' + f.modificat));
          b.disabled = !!f.error;
          b.title = g[0] + '/' + f.fitxer;
          b.onclick = function () {
            tanca();
            crida('GET', '/api/obre?carpeta=' + g[0] + '&fitxer=' + encodeURIComponent(f.fitxer)).then(function (d) {
              if (d._codi !== 200) return avis(d.error, true);
              carrega(d, g[0] === 'simulacions' ? f.fitxer : null);
              avis('Obert: ' + g[0] + '/' + f.fitxer);
            });
          };
          li.appendChild(b);
          ul.appendChild(li);
        });
        cos.appendChild(ul);
      });
      finestra('Obre una simulació', cos, [{ text: 'Tanca' }]);
    }).catch(function () { avis('No hi ha connexió amb el servidor. Torna a engegar ./planisim.sh', true); });
  }

  $('b-nova').onclick = function () { siCanvis(function () { carrega(nou(), null); mostra('enunciat'); }); };
  $('b-obre').onclick = function () { siCanvis(obre); };
  $('b-desa').onclick = desa;
  $('b-desacom').onclick = desaCom;
  $('b-exporta').onclick = function () {
    var e = errorsDe(doc);
    if (e.length) return avis('Revisa l\'enunciat: ' + e[0], true);
    var blob = new Blob([JSON.stringify(net(doc), null, 2) + '\n'], { type: 'application/json' });
    var a = el('a');
    a.href = URL.createObjectURL(blob);
    a.download = fitxer || nomPerDefecte() + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };
  $('b-importa').onclick = function () { siCanvis(function () { $('f-importa').click(); }); };
  $('f-importa').onchange = function () {
    var f = this.files[0];
    this.value = '';
    if (!f) return;
    var lector = new FileReader();
    lector.onload = function () {
      var d;
      try { d = JSON.parse(lector.result); } catch (e) { return avis(f.name + ' no és un JSON correcte.', true); }
      if (!d || d.format !== 'planisim') return avis(f.name + ' no és un fitxer de PlaniSim.', true);
      var e = errorsDe(d);
      if (e.length) return avis(f.name + ': ' + e[0], true);
      carrega(d, null);
      canvis = true;
      estatFitxer();
      avis('Importat: ' + f.name + (servidor ? '. Desa\'l per tenir-lo a la carpeta de simulacions.' : ''));
    };
    lector.readAsText(f);
  };
  $('b-imprimeix').onclick = function () {
    if (!simula()) return;
    mostra('simulacio');
    para();
    posa(sim.N);
    setTimeout(function () { window.print(); }, 150);
  };

  window.addEventListener('beforeunload', function (e) {
    if (canvis && fitxer) { e.preventDefault(); e.returnValue = ''; }
  });

  // l'esborrany: si es tanca el navegador sense desar, es recupera en tornar-lo a obrir
  function desaEsborrany() {
    try { localStorage.setItem(CLAU_ESBORRANY, JSON.stringify({ doc: doc, fitxer: fitxer, canvis: canvis })); } catch (e) { /* sense emmagatzematge */ }
  }
  function recuperaEsborrany() {
    try {
      var e = JSON.parse(localStorage.getItem(CLAU_ESBORRANY) || 'null');
      if (e && e.doc && Array.isArray(e.doc.processos) && e.doc.processos.length) {
        doc = e.doc; fitxer = e.fitxer || null; canvis = !!e.canvis;
        return true;
      }
    } catch (x) { /* res */ }
    return false;
  }

  // ================================================================ l'inici
  var recuperat = recuperaEsborrany();
  pintaEnunciat();
  estatFitxer();
  if (recuperat && canvis) avis('S\'ha recuperat la simulació que tenies oberta.');
  fetch('/api/info').then(function (r) { return r.json(); }).then(function (i) {
    servidor = !!i.servidor;
    carpeta = i.simulacions;
  }).catch(function () { servidor = false; }).then(function () {
    document.querySelectorAll('button.servidor').forEach(function (b) {
      b.disabled = !servidor;
      if (!servidor) b.title = 'Per desar i obrir fitxers, engega el simulador amb ./planisim.sh';
    });
    if (!servidor) return avis('Has obert la pàgina sense el servidor: pots simular, exportar i importar, però no desar. Engega-ho amb ./planisim.sh');
    // ?obre=exemples/fitxer.json&cicle=4 obre directament una simulació (per exemple, per projectar-la a classe)
    var qs = new URLSearchParams(location.search), obreQ = qs.get('obre');
    if (obreQ && /^(exemples|simulacions)\/[^/]+\.json$/.test(obreQ)) {
      var parts = obreQ.split('/');
      crida('GET', '/api/obre?carpeta=' + parts[0] + '&fitxer=' + encodeURIComponent(parts[1])).then(function (d) {
        if (d._codi !== 200) return avis(d.error, true);
        carrega(d, parts[0] === 'simulacions' ? parts[1] : null);
        var c = parseInt(qs.get('cicle'), 10);
        if (c > 0) posa(c);
        var fila = qs.get('fila');
        if (fila && sim.taula[fila]) triaFila(fila);
      });
    }
  });
})();
