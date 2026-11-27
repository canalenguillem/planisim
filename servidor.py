#!/usr/bin/env python3
"""PlaniSim · simulador de planificació de processos (Sistemes Operatius Monolloc).

Engega un servidor web petit, només per a aquest ordinador (127.0.0.1), i obre el simulador al navegador.
Les simulacions que deses van a la carpeta simulacions/, en fitxers .json que pots obrir amb qualsevol editor.

    python3 servidor.py                 (o ./planisim.sh)
    python3 servidor.py --port 9000     un altre port
    python3 servidor.py --sense-navegador

Per aturar-lo: Ctrl+C al terminal.

Només fa servir la biblioteca estàndard de Python 3: no cal instal·lar res.
"""
import argparse
import datetime
import json
import os
import re
import socket
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from socketserver import ThreadingMixIn
from urllib.parse import parse_qs, unquote, urlparse

VERSIO = '1.0'
AQUI = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(AQUI, 'web')
CARPETES = {'simulacions': os.path.join(AQUI, 'simulacions'), 'exemples': os.path.join(AQUI, 'exemples')}
TIPUS = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
         '.json': 'application/json; charset=utf-8', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.png': 'image/png',
         '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'}
ALGORISMES = ('FIFO', 'SJF', 'SRT', 'RR')
NOM_FITXER = re.compile(r'^[\w][\w .\-]{0,60}$', re.UNICODE)
NOM_PROCES = re.compile(r'^[A-Za-z0-9]{1,3}$')


def valida(d):
    """Retorna un missatge d'error, o None si la simulació està bé."""
    if not isinstance(d, dict) or d.get('format') != 'planisim':
        return 'no és un fitxer de PlaniSim'
    if d.get('algorisme') not in ALGORISMES:
        return 'algorisme desconegut'
    if d['algorisme'] == 'RR' and not (isinstance(d.get('quantum'), int) and 1 <= d['quantum'] <= 50):
        return 'el quàntum ha de ser un nombre entre 1 i 50'
    ps = d.get('processos')
    if not isinstance(ps, list) or not 1 <= len(ps) <= 26:
        return 'hi ha d\'haver entre 1 i 26 processos'
    vistos = set()
    for p in ps:
        if not isinstance(p, dict) or not NOM_PROCES.match(str(p.get('nom', ''))):
            return 'nom de procés no vàlid'
        if p['nom'] in vistos:
            return 'el procés %s surt dues vegades' % p['nom']
        vistos.add(p['nom'])
        if not (isinstance(p.get('arribada'), int) and 1 <= p['arribada'] <= 200):
            return 'l\'arribada de %s ha de ser un nombre entre 1 i 200' % p['nom']
        r = p.get('rafegues')
        if not (isinstance(r, list) and len(r) % 2 == 1 and all(isinstance(x, int) and 1 <= x <= 99 for x in r)):
            return 'les ràfegues de %s no són vàlides (CPU, E/S, CPU..., de 1 a 99)' % p['nom']
    return None


def llista(carpeta):
    fitxers = []
    if not os.path.isdir(carpeta):
        return fitxers
    for nom in sorted(os.listdir(carpeta), key=str.lower):
        if not nom.endswith('.json'):
            continue
        cami = os.path.join(carpeta, nom)
        try:
            with open(cami, encoding='utf-8') as f:
                d = json.load(f)
            err = valida(d)
        except (OSError, ValueError) as e:
            d, err = {}, 'no es pot llegir (%s)' % e.__class__.__name__
        fitxers.append(dict(fitxer=nom, titol=d.get('titol') or nom[:-5], algorisme=d.get('algorisme'),
                            quantum=d.get('quantum'), processos=len(d.get('processos') or []), error=err,
                            modificat=datetime.datetime.fromtimestamp(os.path.getmtime(cami)).strftime('%d/%m/%Y %H:%M')))
    return fitxers


def desa(fitxer, dades, sobreescriu):
    if not fitxer.endswith('.json'):
        fitxer += '.json'
    if not NOM_FITXER.match(fitxer[:-5]):
        return 400, {'error': 'Nom de fitxer no vàlid: fes servir lletres, xifres, espais, guions i punts.'}
    err = valida(dades)
    if err:
        return 400, {'error': 'La simulació no és vàlida: ' + err + '.'}
    carpeta = CARPETES['simulacions']
    os.makedirs(carpeta, exist_ok=True)
    cami = os.path.join(carpeta, fitxer)
    if os.path.exists(cami) and not sobreescriu:
        return 409, {'error': 'Ja hi ha un fitxer que es diu %s.' % fitxer, 'existeix': True}
    dades['desat'] = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
    temporal = cami + '.desant'
    with open(temporal, 'w', encoding='utf-8') as f:     # primer a un fitxer temporal: si alguna cosa falla,
        json.dump(dades, f, ensure_ascii=False, indent=2)  # el que hi havia no es perd
        f.write('\n')
        f.flush()
        os.fsync(f.fileno())
    os.replace(temporal, cami)
    return 200, {'fitxer': fitxer, 'cami': cami}


class Gestor(BaseHTTPRequestHandler):
    server_version = 'PlaniSim/' + VERSIO

    def log_message(self, fmt, *args):     # el terminal net: només els errors
        if args and str(args[1])[:1] in '45':
            sys.stderr.write('  [%s] %s\n' % (self.log_date_time_string(), fmt % args))

    def envia(self, codi, cos, tipus='application/json; charset=utf-8'):
        if not isinstance(cos, bytes):
            cos = json.dumps(cos, ensure_ascii=False).encode('utf-8')
        self.send_response(codi)
        self.send_header('Content-Type', tipus)
        self.send_header('Content-Length', str(len(cos)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(cos)

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == '/api/info':
            return self.envia(200, {'versio': VERSIO, 'simulacions': CARPETES['simulacions'], 'servidor': True})
        if url.path == '/api/llista':
            return self.envia(200, {k: llista(v) for k, v in CARPETES.items()})
        if url.path == '/api/obre':
            qs = parse_qs(url.query)
            carpeta = CARPETES.get((qs.get('carpeta') or [''])[0])
            fitxer = os.path.basename((qs.get('fitxer') or [''])[0])
            if not carpeta or not fitxer.endswith('.json'):
                return self.envia(400, {'error': 'Petició no vàlida.'})
            try:
                with open(os.path.join(carpeta, fitxer), encoding='utf-8') as f:
                    d = json.load(f)
            except FileNotFoundError:
                return self.envia(404, {'error': 'No hi ha cap fitxer que es digui %s.' % fitxer})
            except ValueError as e:
                return self.envia(400, {'error': '%s no és un JSON correcte: %s' % (fitxer, e)})
            err = valida(d)
            if err:
                return self.envia(400, {'error': '%s: %s.' % (fitxer, err)})
            return self.envia(200, d)
        # fitxers del simulador
        cami = unquote(url.path).lstrip('/') or 'index.html'
        ple = os.path.normpath(os.path.join(WEB, cami))
        if not ple.startswith(WEB + os.sep) or not os.path.isfile(ple):
            return self.envia(404, {'error': 'No trobat'})
        with open(ple, 'rb') as f:
            self.envia(200, f.read(), TIPUS.get(os.path.splitext(ple)[1], 'application/octet-stream'))

    def do_POST(self):
        if urlparse(self.path).path != '/api/desa':
            return self.envia(404, {'error': 'No trobat'})
        try:
            mida = int(self.headers.get('Content-Length') or 0)
            if mida > 1_000_000:
                return self.envia(413, {'error': 'Massa gran.'})
            p = json.loads(self.rfile.read(mida).decode('utf-8'))
            codi, cos = desa(str(p.get('fitxer', '')).strip(), p.get('dades'), bool(p.get('sobreescriu')))
        except (ValueError, AttributeError):
            codi, cos = 400, {'error': 'Petició no vàlida.'}
        except OSError as e:
            codi, cos = 500, {'error': 'No s\'ha pogut desar: %s' % e}
        if codi == 200:
            print('  Desat: %s' % cos['cami'])
        self.envia(codi, cos)


class Servidor(ThreadingMixIn, HTTPServer):
    daemon_threads = True


def obre_servidor(port):
    for p in range(port, port + 20):
        try:
            return Servidor(('127.0.0.1', p), Gestor), p
        except OSError:
            continue
    sys.exit('No hi ha cap port lliure entre el %d i el %d.' % (port, port + 19))


def main():
    ap = argparse.ArgumentParser(description='PlaniSim: simulador de planificació de processos.')
    ap.add_argument('--port', type=int, default=8765, help='port on escolta (per defecte, 8765)')
    ap.add_argument('--sense-navegador', action='store_true', help='no obris el navegador')
    a = ap.parse_args()
    os.makedirs(CARPETES['simulacions'], exist_ok=True)
    srv, port = obre_servidor(a.port)
    url = 'http://127.0.0.1:%d/' % port
    print('PlaniSim %s · simulador de planificació de processos' % VERSIO)
    print('  Obre aquesta adreça al navegador: %s' % url)
    print('  Les simulacions es desen a:       %s' % CARPETES['simulacions'])
    print('  Per aturar-lo, prem Ctrl+C.')
    if not a.sense_navegador:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\nAturat. Fins aviat!')
    finally:
        srv.server_close()


if __name__ == '__main__':
    main()
