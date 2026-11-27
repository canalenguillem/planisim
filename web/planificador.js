/* PlaniSim · el motor de la simulació.
 *
 * Fa el mateix que el planificador del llibre (03_PRODUCCIO/_eines/planificador.py), amb les mateixes regles:
 *   - Els cicles es compten des de l'1. Un procés que arriba al cicle k ja es pot executar al cicle k.
 *   - Inici = primer cicle a la CPU · Fi = cicle de la F (l'últim de CPU)
 *   - Resposta = Inici − Arribada · Servei = Fi − Arribada + 1 · Espera = Servei − CPU − E/S
 *   - Empats a la cua: primer el nou, després el que torna de l'E/S (si en tornen dos, el que hi va entrar abans),
 *     l'últim el que ha esgotat el quàntum. L'E/S no té cua: diversos processos en poden fer alhora.
 *   - SJF i SRT ordenen la cua pel que li queda a cada procés de la ràfega actual (a igualtat, l'ordre de la cua).
 *   - SRT: quan entra a la cua un procés més curt que el que li queda al de la CPU (un de nou o un que
 *     torna d'E/S), l'expulsa.
 *
 * A més de la graella, apunta què passa a cada cicle (qui arriba, qui surt de la CPU i per què, qui entra...),
 * que és el que fa servir l'explicació de cada cicle (narra.js).
 */
(function (arrel) {
  'use strict';

  var MAX_CICLES = 500;

  function trunca(x) {
    // com fa el llibre: dos decimals tallats, sense zeros de sobra (6,66 · 4,4 · 1)
    var v = Math.floor(x * 100 + 1e-9) / 100;
    var s = v.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    return s.replace('.', ',');
  }

  function simula(procs, alg, q) {
    // procs: [{nom, arribada, rafegues: [CPU, E/S, CPU, ...]}]   alg: 'FIFO' | 'SJF' | 'SRT' | 'RR'
    if (alg !== 'RR') q = null;
    var noms = procs.map(function (p) { return p.nom; });
    var P = {}, rest = {}, graella = {};
    procs.forEach(function (p) {
      P[p.nom] = p;
      rest[p.nom] = p.rafegues.slice();
      graella[p.nom] = [];
    });
    var cua = [], cpu = null, qleft = 0;
    var esFins = new Map(), esDes = {};          // qui fa E/S: fins a quin cicle, i des de quin
    var cues = [], fi = {}, inici = {}, events = [], estats = [];
    var acabats = 0, cicle = 1;
    var curt = alg === 'SJF' || alg === 'SRT';

    while (acabats < noms.length) {
      if (cicle > MAX_CICLES) throw new Error('La simulació passa de ' + MAX_CICLES + ' cicles.');
      var ev = { k: cicle, surt: null, entrants: [], expulsio: null, noExpulsa: null,
                 entra: null, candidats: null, segueix: null, aturada: false, acabaRafega: null };
      // a l'inici del cicle: qui surt de la CPU
      var expulsat = null;
      if (cpu !== null) {
        if (rest[cpu][0] === 0) {
          rest[cpu].shift();
          if (!rest[cpu].length) {
            fi[cpu] = cicle - 1;
            acabats++;
            ev.surt = { nom: cpu, motiu: 'fi' };
          } else {
            var d = rest[cpu].shift();
            esFins.set(cpu, cicle + d);
            esDes[cpu] = cicle;
            ev.surt = { nom: cpu, motiu: 'es', durada: d };
          }
          cpu = null;
        } else if (alg === 'RR' && qleft === 0) {
          expulsat = cpu;
          cpu = null;
          ev.surt = { nom: expulsat, motiu: 'quantum' };
        }
      }
      if (acabats === noms.length) break;

      var arriben = noms.filter(function (n) { return P[n].arribada === cicle; });
      var tornen = [];
      esFins.forEach(function (f, n) { if (f === cicle) tornen.push(n); });
      tornen.sort(function (a, b) { return esDes[a] - esDes[b]; });
      arriben.forEach(function (n) { cua.push(n); ev.entrants.push({ nom: n, motiu: 'nou' }); });
      tornen.forEach(function (n) { esFins.delete(n); cua.push(n); ev.entrants.push({ nom: n, motiu: 'es' }); });
      if (expulsat !== null) { cua.push(expulsat); ev.entrants.push({ nom: expulsat, motiu: 'quantum' }); }

      // SRT: si entra a la cua un de més curt que el que li queda al de la CPU (un de nou o un que
      // torna d'E/S), l'expulsa
      var entrenCua = arriben.concat(tornen);
      if (alg === 'SRT' && cpu !== null && entrenCua.length) {
        var nou = entrenCua[0];
        entrenCua.forEach(function (n) { if (rest[n][0] < rest[nou][0]) nou = n; });
        var dades = { nou: nou, vell: cpu, necessita: rest[nou][0], queda: rest[cpu][0],
                      motiu: arriben.indexOf(nou) >= 0 ? 'nou' : 'es' };
        if (rest[nou][0] < rest[cpu][0]) {
          ev.expulsio = dades;
          cua.push(cpu);
          cpu = null;
        } else {
          ev.noExpulsa = dades;
        }
      }
      if (curt) cua.sort(function (a, b) { return rest[a][0] - rest[b][0]; });   // sort estable

      if (cpu === null && cua.length) {
        ev.candidats = cua.map(function (n) { return { nom: n, queda: rest[n][0] }; });
        cpu = cua.shift();
        qleft = q;
        var primer = !(cpu in inici);
        if (primer) inici[cpu] = cicle;
        ev.entra = { nom: cpu, primer: primer };
      } else if (cpu !== null) {
        ev.segueix = { nom: cpu, usat: q === null ? null : q - qleft };
      } else {
        ev.aturada = true;
      }

      noms.forEach(function (n) {
        graella[n].push(n === cpu ? 'X' : esFins.has(n) ? 'W' : '');
      });
      cues.push(cua.slice());
      var es = [];
      esFins.forEach(function (f, n) { es.push({ nom: n, queda: f - cicle }); });
      var queda = {};
      noms.forEach(function (n) { queda[n] = rest[n].length ? rest[n][0] : 0; });
      estats.push({
        cpu: cpu, cua: cua.slice(), es: es, queda: queda,
        perArribar: noms.filter(function (n) { return P[n].arribada > cicle; }),
        acabats: noms.filter(function (n) { return n in fi; })
      });

      if (cpu !== null) {
        rest[cpu][0] -= 1;
        if (q !== null) qleft -= 1;
        if (rest[cpu][0] === 0) ev.acabaRafega = { nom: cpu, ultima: rest[cpu].length === 1, es: rest[cpu][1] || 0 };
      }
      events.push(ev);
      cicle++;
    }

    // la F marca l'últim cicle de CPU
    noms.forEach(function (n) { graella[n][fi[n] - 1] = 'F'; });

    var taula = {};
    procs.forEach(function (p) {
      var n = p.nom, r = p.rafegues, cpuT = 0, esT = 0;
      r.forEach(function (x, i) { if (i % 2 === 0) cpuT += x; else esT += x; });
      var servei = fi[n] - p.arribada + 1;
      taula[n] = {
        arribada: p.arribada, cpu: cpuT, es: esT, inici: inici[n], fi: fi[n],
        resposta: inici[n] - p.arribada, servei: servei, espera: servei - cpuT - esT
      };
    });
    return { noms: noms, alg: alg, q: q, procs: procs, graella: graella, cues: cues, taula: taula,
             events: events, estats: estats, N: cues.length };
  }

  function mitjanes(taula) {
    var noms = Object.keys(taula), m = {};
    ['resposta', 'servei', 'espera'].forEach(function (c) {
      var s = 0;
      noms.forEach(function (n) { s += taula[n][c]; });
      m[c] = trunca(s / noms.length);
    });
    return m;
  }

  var api = { simula: simula, mitjanes: mitjanes, trunca: trunca, MAX_CICLES: MAX_CICLES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else arrel.Planificador = api;
})(this);
