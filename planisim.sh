#!/bin/sh
# Engega PlaniSim. Fes-lo servir des de la carpeta descomprimida:  ./planisim.sh
cd "$(dirname "$0")" || exit 1
if ! command -v python3 >/dev/null 2>&1; then
    echo "Cal Python 3. A Ubuntu s'instal·la amb:  sudo apt install python3"
    exit 1
fi
exec python3 servidor.py "$@"
