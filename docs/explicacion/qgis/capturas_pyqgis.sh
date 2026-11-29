#!/bin/sh
# Corre capturas_pyqgis.py con el Python que trae QGIS (macOS), sin abrir la ventana.
# Por defecto usa QGIS 3.44 LTR (/Applications/QGIS.app); otra versión: QGIS_APP=/Applications/QGIS-final-4_2_2.app ./capturas_pyqgis.sh
# Las capturas van a ../capturas; para no pisarlas: CAPTURAS=/otra/carpeta ./capturas_pyqgis.sh
Q=${QGIS_APP:-/Applications/QGIS.app}/Contents
export PYTHONHOME=$Q/Frameworks PROJ_DATA=$Q/Resources/qgis/proj QT_QPA_PLATFORM=offscreen
export QGIS_PREFIX=$Q/MacOS QGIS_PLUGINS=$Q/Resources/qgis/python/plugins QGIS_PROVIDERS=$Q/PlugIns/qgis QGIS_DATA=$Q/Resources/qgis
exec $Q/MacOS/python3.12 -u "$(dirname "$0")/capturas_pyqgis.py"
