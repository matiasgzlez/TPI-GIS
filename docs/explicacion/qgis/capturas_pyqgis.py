# Capturas de QGIS para el documento, con el motor de QGIS 4.2 (PyQGIS) sin abrir la app: arma el panel de
# capas y el lienzo del mapa de QGIS con las capas del TPI (PostGIS, y WMS/WFS de GeoServer), repite los
# pasos de la parte B, abre la tabla de atributos y los diálogos de Procesos, y los guarda como imágenes.
# Correr con ./capturas_pyqgis.sh
import os, sys
from qgis.core import (QgsApplication, QgsProject, QgsVectorLayer, QgsRasterLayer, QgsDataSourceUri, QgsCoordinateReferenceSystem,
                       QgsCoordinateTransform, QgsSymbol, QgsSingleSymbolRenderer, QgsCategorizedSymbolRenderer, QgsRendererCategory,
                       QgsPalLayerSettings, QgsVectorLayerSimpleLabeling, QgsTextFormat, QgsTextBufferSettings, QgsField,
                       QgsVectorLayerCache, QgsLayerTreeModel, QgsProviderRegistry, QgsMapSettings, QgsMapRendererParallelJob, QgsRectangle)
from qgis.gui import QgsMapCanvas, QgsLayerTreeView, QgsLayerTreeMapCanvasBridge, QgsAttributeTableModel, QgsAttributeTableFilterModel, QgsAttributeTableView
from qgis.PyQt.QtCore import QEventLoop, QTimer, Qt
from qgis.PyQt.QtGui import QColor, QFont, QPixmap
from qgis.PyQt.QtCore import QSize
from qgis.PyQt.QtWidgets import QWidget, QHBoxLayout, QVBoxLayout, QLabel, QSplitter

app = QgsApplication([], True)
app.setPrefixPath(os.environ['QGIS_PREFIX'], True)
QgsApplication.setPluginPath(os.environ['QGIS_PROVIDERS'])
QgsApplication.setPkgDataPath(os.environ['QGIS_DATA'])
app.initQgis()
print(QgsApplication.showSettings()[:0], 'proveedores:', len(QgsProviderRegistry.instance().providerList()))
sys.path.append(os.environ['QGIS_PLUGINS'])
from processing.core.Processing import Processing
Processing.initialize()
import processing
from qgis.analysis import QgsNativeAlgorithms

SALIDA = os.environ.get('CAPTURAS') or os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'capturas'))
proyecto = QgsProject.instance()
proyecto.setCrs(QgsCoordinateReferenceSystem('EPSG:5347'))
proyecto.setEllipsoid('EPSG:7030')
# De WGS 84 (las capas) a POSGAR 2007 faja 5 (el proyecto) hay dos caminos; queda guardado el más preciso
# (0,5 m), así QGIS no pregunta "Seleccionar transformación" al abrir el proyecto.
from qgis.core import QgsDatumTransform
_origen, _destino = QgsCoordinateReferenceSystem('EPSG:4326'), QgsCoordinateReferenceSystem('EPSG:5347')
_ops = sorted(QgsDatumTransform.operations(_origen, _destino), key=lambda o: o.accuracy if o.accuracy > 0 else 1e9)
_contexto = proyecto.transformContext()
_contexto.addCoordinateOperation(_origen, _destino, _ops[0].proj)
proyecto.setTransformContext(_contexto)
print('transformación:', _ops[0].name, _ops[0].accuracy)
app.setFont(QFont('Helvetica Neue', 12))

def esperar(ms):
    loop = QEventLoop(); QTimer.singleShot(ms, loop.quit); loop.exec()

def pg(tabla, esquema='ign', filtro='', nombre=None):
    uri = QgsDataSourceUri(); uri.setConnection('127.0.0.1', '5432', 'tpi', 'postgres', 'postgres')
    uri.setDataSource(esquema, tabla, 'geom', filtro); uri.setKeyColumn('gid' if esquema == 'ign' or tabla in ('localidades_franja', 'puentes_rn11') else ('id' if tabla == 'rn11_chaco' else 'km'))
    c = QgsVectorLayer(uri.uri(False), nombre or tabla, 'postgres'); print(nombre or tabla, c.isValid(), c.featureCount()); return c

def simbolo(capa, color, ancho=None, borde=None, tam=None, alpha=None):
    s = QgsSymbol.defaultSymbol(capa.geometryType()); c = QColor(color)
    if alpha is not None: c.setAlpha(alpha)
    s.setColor(c)
    l = s.symbolLayer(0)
    if ancho is not None and hasattr(l, 'setWidth'): l.setWidth(ancho)
    if tam is not None: s.setSize(tam)
    if borde is not None and hasattr(l, 'setStrokeColor'): l.setStrokeColor(QColor(borde))
    capa.setRenderer(QgsSingleSymbolRenderer(s))

def rotular(capa, expresion, tam=9):
    p = QgsPalLayerSettings(); p.fieldName = expresion; p.isExpression = True
    f = QgsTextFormat(); f.setSize(tam); f.setColor(QColor('#1d1d1f'))
    b = QgsTextBufferSettings(); b.setEnabled(True); b.setSize(1); b.setColor(QColor('white')); f.setBuffer(b)
    p.setFormat(f); capa.setLabeling(QgsVectorLayerSimpleLabeling(p)); capa.setLabelsEnabled(True)

provincias = pg('provincias', nombre='Provincias'); simbolo(provincias, '#f4efe4', borde='#8a8a8a')
chaco = pg('provincias', filtro="provincia = 'Chaco'", nombre='Chaco'); simbolo(chaco, '#fff6e0', borde='#c2410c')
cursos = pg('curso_de_agua_hid', nombre='Cursos de agua'); simbolo(cursos, '#4a90c2', ancho=0.3)
red = pg('red_vial', nombre='Red vial'); simbolo(red, '#b9b2a6', ancho=0.25)
localidades = pg('localidades', filtro="provincia = 'Chaco'", nombre='Localidades de Chaco'); simbolo(localidades, '#555555', tam=1.4)
rn11 = pg('rn11_chaco', 'analisis', nombre='RN11 en Chaco'); simbolo(rn11, '#d62d20', ancho=1.2)
influencia = pg('influencia', 'analisis', nombre='Áreas de influencia')
franja_loc = pg('localidades_franja', 'analisis', nombre='Localidades por franja')
puentes = pg('puentes_rn11', 'analisis', nombre='Puentes sobre la RN11'); simbolo(puentes, '#111111', tam=3.2)
cat = []
for v, col, et in [(10, '#f97316', 'hasta 10 km'), (20, '#fde68a', 'entre 10 y 20 km')]:
    s = QgsSymbol.defaultSymbol(influencia.geometryType()); c = QColor(col); c.setAlpha(110); s.setColor(c); s.symbolLayer(0).setStrokeColor(QColor(col))
    cat.append(QgsRendererCategory(v, s, et))
influencia.setRenderer(QgsCategorizedSymbolRenderer('km', cat))
cat = []
for v, col, et in [(1, '#b91c1c', 'Franja 1: hasta 10 km'), (2, '#d97706', 'Franja 2: 10 a 20 km')]:
    s = QgsSymbol.defaultSymbol(franja_loc.geometryType()); s.setColor(QColor(col)); s.setSize(2.6)
    cat.append(QgsRendererCategory(v, s, et))
franja_loc.setRenderer(QgsCategorizedSymbolRenderer('franja', cat))
rotular(franja_loc, "case when canthab > 0 then nombre || ' (' || format_number(canthab, 0) || ')' else '' end", 8)
rotular(puentes, "coalesce(cruza, 'puente')", 7.5)
wms = QgsRasterLayer('crs=EPSG:3857&dpiMode=7&format=image/png&layers=red_vial&styles&url=http://127.0.0.1:8080/geoserver/tpi/wms', 'Red vial (WMS de GeoServer)', 'wms')
wfs = QgsVectorLayer("http://127.0.0.1:8080/geoserver/tpi/wfs?service=WFS&version=2.0.0&request=GetFeature&typename=tpi:localidades&srsname=EPSG:4326&sql=SELECT * FROM localidades WHERE provincia = 'Chaco'", 'Localidades (WFS de GeoServer)', 'WFS')
print('wms', wms.isValid(), 'wfs', wfs.isValid())

# "Ventana" de QGIS: panel de Capas a la izquierda y el lienzo del mapa.
ventana = QWidget(); ventana.resize(1500, 900)
ventana.setStyleSheet('QWidget { background: #f5f5f5; } QLabel#t { font-weight: 600; padding: 6px; }')
caja = QHBoxLayout(ventana); caja.setContentsMargins(0, 0, 0, 0)
izq = QWidget(); izq.setFixedWidth(330); vi = QVBoxLayout(izq); vi.setContentsMargins(4, 4, 4, 4)
t = QLabel('Capas'); t.setObjectName('t'); vi.addWidget(t)
arbol = QgsLayerTreeView(); modelo = QgsLayerTreeModel(proyecto.layerTreeRoot()); modelo.setFlag(QgsLayerTreeModel.Flag.AllowNodeChangeVisibility); modelo.setFlag(QgsLayerTreeModel.Flag.ShowLegend); arbol.setModel(modelo); vi.addWidget(arbol)
lienzo = QLabel(); lienzo.setFixedSize(1170, 900); lienzo.setStyleSheet('background:#e8eef2; border-left:1px solid #bbb;')
caja.addWidget(izq); caja.addWidget(lienzo)
estado = {'extension': None, 'seleccion': QColor('#e11d48')}
ventana.show()

def extension(capa, margen=0.1):
    tr = QgsCoordinateTransform(capa.crs(), proyecto.crs(), proyecto)
    e = tr.transformBoundingBox(capa.extent()); e.scale(1 + margen); estado['extension'] = e

def render(ancho=1170, alto=900, escala=2):
    ms = QgsMapSettings()
    ms.setLayers(proyecto.layerTreeRoot().checkedLayers())
    ms.setDestinationCrs(proyecto.crs()); ms.setEllipsoid('EPSG:7030')
    ms.setOutputSize(QSize(ancho * escala, alto * escala)); ms.setOutputDpi(96 * escala)
    ms.setExtent(estado['extension']); ms.setBackgroundColor(QColor('#e8eef2')); ms.setSelectionColor(estado['seleccion'])
    ms.setTransformContext(proyecto.transformContext())
    job = QgsMapRendererParallelJob(ms); job.start(); job.waitForFinished()
    return job.renderedImage()

def dibujar(ms=0):
    img = render(); img.setDevicePixelRatio(2)
    lienzo.setPixmap(QPixmap.fromImage(img)); esperar(200)

def guardar_mapa(nombre):
    render(1400, 1000, 2).save(os.path.join(SALIDA, nombre))

def foto(nombre, widget=None):
    (widget or ventana).grab().save(os.path.join(SALIDA, nombre)); print('captura', nombre)

def visible(capa, si):
    proyecto.layerTreeRoot().findLayer(capa.id()).setItemVisibilityChecked(si)

def tabla(capa, nombre, w=1100, h=560, campos=None):
    # Tabla de atributos (los mismos datos que muestra "Abrir tabla de atributos" de QGIS).
    from qgis.PyQt.QtWidgets import QTableWidget, QTableWidgetItem
    nombres = campos or [f.name() for f in capa.fields() if f.name() not in ('geom',)]
    filas = list(capa.getFeatures())
    v = QTableWidget(len(filas), len(nombres)); v.setHorizontalHeaderLabels(nombres); v.resize(w, h)
    v.setWindowTitle(f'{capa.name()} — Entidades totales: {len(filas)}')
    v.setStyleSheet('QTableWidget { background: white; gridline-color: #ddd; } QHeaderView::section { background: #eee; padding: 4px; font-weight: 600; }')
    for i, f in enumerate(filas):
        for j, n in enumerate(nombres):
            val = f[n]
            v.setItem(i, j, QTableWidgetItem('NULL' if val is None or str(val) == 'NULL' else str(val)))
    v.resizeColumnsToContents(); v.show(); esperar(400)
    marco = QWidget(); lay = QVBoxLayout(marco); lay.setContentsMargins(0, 0, 0, 0)
    titulo = QLabel(f'  Tabla de atributos — {capa.name()} — Entidades totales: {len(filas)}'); titulo.setStyleSheet('background:#dcdcdc; padding:8px; font-weight:600;')
    lay.addWidget(titulo); lay.addWidget(v); marco.resize(w, h + 34); marco.show(); esperar(400)
    foto(nombre, marco); marco.close()

# 1. Capas del IGN leídas directo de PostGIS.
proyecto.addMapLayers([localidades, red, cursos, chaco, provincias])
for c in [provincias, chaco, cursos, red, localidades]: proyecto.layerTreeRoot().findLayer(c.id()).setExpanded(False)
extension(chaco, 0.25); dibujar(); foto('qgis_01_postgis.png')
# 2. Lo mismo pedido a GeoServer: WMS (imagen) y WFS (entidades).
visible(red, False); visible(localidades, False)
proyecto.addMapLayers([wfs, wms]); simbolo(wfs, '#7c3aed', tam=2.2)
dibujar(2500); foto('qgis_02_wms_wfs.png')
tabla(wfs, 'qgis_03_tabla_wfs.png', campos=['nombre', 'tipo', 'departamen', 'provincia', 'canthab'])
proyecto.removeMapLayers([wms.id(), wfs.id()]); visible(red, True); visible(localidades, True)
# B.0 seleccionar la RN11 nacional con una expresión (igual que el WHERE del SQL).
n = red.selectByExpression("\"nro_ruta\" = '11' AND \"administra\" = 'Nacional'")
print('seleccionados', red.selectedFeatureCount())
extension(chaco, 0.25); dibujar(); foto('qgis_04_seleccion_rn11.png')
red.removeSelection()
# B.1 la traza recortada y su longitud (campo virtual con $length, elipsoidal en km).
proyecto.addMapLayers([rn11]); rn11.addExpressionField('round($length / 1000, 3)', QgsField('km_elipsoide'))
extension(rn11, 0.12); dibujar(); foto('qgis_06_rn11.png'); guardar_mapa('mapa_b1_rn11.png')
tabla(rn11, 'qgis_05_longitud.png', 900, 560, campos=['id', 'gid_red_vial', 'nombre', 'tipo', 'revestimie', 'km_elipsoide'])
# B.2 franjas de 10 y 20 km y localidades por franja.
proyecto.addMapLayers([franja_loc, influencia]); extension(influencia, 0.08); dibujar(); foto('qgis_07_franjas.png'); guardar_mapa('mapa_b2_franjas.png')
tabla(franja_loc, 'qgis_07b_tabla_franjas.png', 1100, 700, campos=['franja', 'nombre', 'departamen', 'tipo', 'canthab', 'distancia_m'])
# B.3 puentes sobre la traza.
proyecto.addMapLayers([puentes]); visible(franja_loc, False); extension(rn11, 0.06); dibujar(); foto('qgis_08_puentes.png'); guardar_mapa('mapa_b3_puentes.png')
tabla(puentes, 'qgis_08b_tabla_puentes.png', 900, 560, campos=['gid', 'tipo', 'cruza', 'distancia_m'])
# El proyecto abre con todo prendido y centrado en la RN11 (en QGIS: Ver → Zoom a la extensión del proyecto).
visible(franja_loc, True)
from qgis.core import QgsReferencedRectangle
proyecto.viewSettings().setDefaultViewExtent(QgsReferencedRectangle(estado['extension'], proyecto.crs()))
proyecto.write(os.path.join(os.path.dirname(__file__), 'parte_b.qgz'))
print('fin')
app.exitQgis()
