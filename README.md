# PlaniSim

Simulador de planificació de processos per al mòdul **Sistemes Operatius Monolloc** (CFGM SMX).

Simula **FIFO**, **SJF**, **SRT** i **Round Robin**, amb ràfegues de CPU i d'E/S. Per a cada cicle mostra la graella, la cua de preparats, la CPU i els processos que fan E/S, i explica què passa i per què. Al final calcula la taula de temps (resposta, servei i espera) i les mitjanes.

## Com s'engega

Només cal Python 3 i un navegador. No s'instal·la res.

**Linux**

```
./planisim.sh
```

**Windows**

```
python servidor.py
```

S'obre el navegador amb el simulador. Si no s'obre sol, obre `http://127.0.0.1:8765/`. No tanquis el terminal mentre el fas servir.

A la carpeta `exemples/` hi ha exercicis de classe per obrir amb el botó **Importa…**.

Instruccions completes: `LLEGEIX-ME.txt`. L'enunciat de la tasca: <https://som.enguillem.es/simulador/>
