/* PlaniSim · l'explicació de cada cicle, com als vídeos: qui arriba, qui surt de la CPU i per què, qui entra i per què.
 * Es fa a partir del que el motor apunta a cada cicle (s.events) i de l'estat (s.estats). */
(function (arrel) {
  'use strict';

  function cicles(n) { return n + (n === 1 ? ' cicle' : ' cicles'); }

  function llista(noms) {
    if (noms.length === 1) return noms[0];
    return noms.slice(0, -1).join(', ') + ' i ' + noms[noms.length - 1];
  }

  // «a A», «a l'A»... amb noms de processos és més clar no posar article: «al procés A»
  function alProces(n) { return 'al procés ' + n; }

  function narra(s, k) {
    var ev = s.events[k - 1], est = s.estats[k - 1], alg = s.alg, q = s.q;
    var curt = alg === 'SJF' || alg === 'SRT';
    var f = [];
    var explicat = {};          // els processos dels quals ja s'ha dit on van

    // 1. qui surt de la CPU a l'inici del cicle
    var surt = ev.surt;
    if (surt) {
      if (surt.motiu === 'fi') f.push(surt.nom + ' ha acabat i deixa la CPU lliure.');
      else if (surt.motiu === 'es') {
        f.push(surt.nom + ' ha acabat la ràfega de CPU i se\'n va a fer E/S durant ' + cicles(surt.durada) + ': W.');
        explicat[surt.nom] = true;
      }
    }

    // 2. els que entren a la cua: els nous, els que tornen de l'E/S i el que ha esgotat el quàntum
    var entrants = ev.entrants;
    var empat = !curt && entrants.length >= 2;
    var directe = ev.entra && entrants.length === 1 && entrants[0].nom === ev.entra.nom && !ev.expulsio;
    entrants.forEach(function (e) {
      var n = e.nom;
      if (e.motiu === 'quantum') {
        f.push(n + ' esgota el quàntum (' + cicles(q) + ' seguits)' + (empat ? '.' : ' i torna al final de la cua.'));
        explicat[n] = true;
        return;
      }
      if (ev.expulsio && ev.expulsio.nou === n) return;              // ho explica la frase de l'expulsió
      if (e.motiu === 'nou') {
        var nec = s.procs.filter(function (p) { return p.nom === n; })[0].rafegues[0];
        if (directe) {
          f.push('Arriba ' + n + ' i necessita ' + cicles(nec) + ' de CPU. La CPU és lliure: entra.');
        } else if (ev.noExpulsa && ev.noExpulsa.nou === n) {
          var x = ev.noExpulsa;
          f.push('Arriba ' + n + ' i necessita ' + x.necessita + '. ' + capital(alProces(x.vell)) + ' li ' +
                 (x.queda === 1 ? 'queda' : 'queden') + ' ' + x.queda + ': ' + n + ' no és més curt, no l\'expulsa. ' +
                 n + ' es posa a la cua.');
        } else if (!empat) {
          f.push('Arriba ' + n + (curt ? ' (' + nec + ')' : '') + ' i es posa a la cua.' +
                 (alg === 'SJF' && ev.segueix ? ' SJF no expulsa: ' + ev.segueix.nom + ' continua.' : ''));
        }
        explicat[n] = true;
      } else {                                                       // torna de l'E/S
        if (directe) f.push(n + ' acaba l\'E/S. La cua és buida i la CPU, lliure: entra en aquest mateix cicle.');
        else if (ev.noExpulsa && ev.noExpulsa.nou === n) {
          var y = ev.noExpulsa;
          f.push(n + ' acaba l\'E/S i necessita ' + y.necessita + '. ' + capital(alProces(y.vell)) + ' li ' +
                 (y.queda === 1 ? 'queda' : 'queden') + ' ' + y.queda + ': ' + n + ' no és més curt, no l\'expulsa. ' +
                 n + ' torna a la cua.');
        } else if (!empat) f.push(n + ' acaba l\'E/S i torna a la cua' + (ev.segueix ? ': la CPU la té ' + ev.segueix.nom + '.' : '.'));
        explicat[n] = true;
      }
    });
    if (empat) {
      var motiu = { nou: 'és nou', es: 'torna de l\'E/S', quantum: 'ha esgotat el quàntum' };
      var parts = entrants.map(function (e) { return e.nom + ', que ' + motiu[e.motiu]; });
      var totsEs = entrants.every(function (e) { return e.motiu === 'es'; });
      f.push('Entren alhora a la cua: primer ' + parts[0] + '; després ' + parts.slice(1).join('; després ') + '. Regla: ' +
             (totsEs ? 'primer el que va començar abans l\'E/S.' : 'passa primer el que fa més temps que no s\'executa.'));
    }

    // 3. SRT: l'expulsió
    if (ev.expulsio) {
      var x2 = ev.expulsio;
      f.push((x2.motiu === 'es' ? x2.nou + ' acaba l\'E/S' : 'Arriba ' + x2.nou) + ' i necessita ' + x2.necessita + '. ' + capital(alProces(x2.vell)) + ' li ' +
             (x2.queda === 1 ? 'queda' : 'queden') + ' ' + x2.queda + ': ' + x2.nou + ' és més curt i li pren la CPU. ' +
             x2.vell + ' torna a la cua amb ' + (x2.queda === 1 ? 'el cicle que li quedava.' : 'els ' + x2.queda + ' que li quedaven.'));
    }

    // 4. qui té la CPU en aquest cicle
    if (ev.aturada) {
      var fanEs = est.es.map(function (e) { return e.nom; });
      f.push('La CPU queda aturada: no hi ha ningú a la cua' +
             (fanEs.length ? ' (' + llista(fanEs) + (fanEs.length === 1 ? ' fa' : ' fan') + ' E/S).' : '.'));
    } else if (ev.entra) {
      var n2 = ev.entra.nom, cand = ev.candidats;
      if (ev.expulsio && ev.expulsio.nou === n2) {
        // ja està dit
      } else if (directe) {
        // ja està dit
      } else if (cand.length === 1) {
        f.push(ev.entra.primer ? 'Entra ' + n2 + ', l\'únic que espera.'
          : n2 + ' torna a la CPU, l\'únic que espera' + (curt ? ', amb ' + (cand[0].queda === 1 ? 'el cicle que li quedava.'
            : 'els ' + cand[0].queda + ' cicles que li quedaven.') : '.'));
      } else if (curt) {
        var empatMin = cand.length > 1 && cand[1].queda === cand[0].queda;
        f.push('A la cua: ' + cand.map(function (c) { return c.nom + ' (' + c.queda + ')'; }).join(', ') + '. Entra ' + n2 + ', ' +
               (alg === 'SJF' ? 'el que necessita menys CPU' : 'el que en té menys per acabar') +
               (empatMin ? ' (empat: passa el que era abans a la cua).' : '.'));
      } else {
        f.push('Entra ' + n2 + ', el primer de la cua.');
      }
      var nomesUn = ev.acabaRafega && ev.acabaRafega.nom === n2;
      if (alg === 'RR' && !nomesUn) f.push('Té ' + cicles(q) + ' de quàntum.');   // a RR, el quàntum, cada cop que algú entra
    } else if (ev.segueix) {
      var n3 = ev.segueix.nom;
      var acaba = ev.acabaRafega && ev.acabaRafega.nom === n3;
      if (!acaba && !ev.noExpulsa && !(alg === 'SJF' && entrants.some(function (e) { return e.motiu === 'nou'; }))) {
        var extra = '';
        if (alg === 'RR') extra = ' Porta ' + (ev.segueix.usat + 1) + ' de ' + cicles(q) + ' de quàntum.';
        else if (alg === 'FIFO' && est.cua.length) extra = ' Amb FIFO, ningú no li pren.';
        else if (alg === 'SJF' && est.cua.length) extra = ' SJF no el treu fins que acaba la ràfega.';
        f.push(n3 + ' continua a la CPU.' + extra);
      }
    }

    // 5. si la ràfega s'acaba en aquest cicle
    if (ev.acabaRafega) {
      var a = ev.acabaRafega;
      var nomes1 = ev.entra && ev.entra.nom === a.nom;
      if (a.ultima) {
        f.push(nomes1 ? a.nom + ' només necessita aquest cicle: F. Acaba aquí.' : a.nom + ' fa el seu últim cicle de CPU: F.');
      } else {
        f.push((nomes1 ? 'Només necessita aquest cicle de CPU' : a.nom + ' fa l\'últim cicle d\'aquesta ràfega') +
               ': al cicle següent farà E/S.');
      }
    }

    if (k === s.N) f.push('Tots han acabat.');
    return f.join(' ');
  }

  function capital(t) { return t.charAt(0).toUpperCase() + t.slice(1); }

  // la fórmula de cada fila de la taula
  function explicaFila(s, n) {
    var t = s.taula[n];
    var buides = [];
    for (var k = t.arribada; k <= t.fi; k++) if (s.graella[n][k - 1] === '') buides.push(k);
    var esp = t.es ? 'Espera = ' + t.servei + ' − ' + t.cpu + ' − ' + t.es + ' = ' + t.espera + ' (CPU ' + t.cpu + ', E/S ' + t.es + ').'
                   : 'Espera = ' + t.servei + ' − ' + t.cpu + ' = ' + t.espera + '.';
    return 'Procés ' + n + ': Inici ' + t.inici + ', Fi ' + t.fi + '. Resposta = ' + t.inici + ' − ' + t.arribada + ' = ' + t.resposta +
           '. Servei = ' + t.fi + ' − ' + t.arribada + ' + 1 = ' + t.servei + '. ' + esp + ' ' +
           (buides.length ? 'Són les caselles buides de la fila: ' + llista(buides.map(String)) + '.'
                          : 'No ha esperat mai: cap casella buida.');
  }

  var api = { narra: narra, explicaFila: explicaFila };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else arrel.Narra = api;
})(this);
