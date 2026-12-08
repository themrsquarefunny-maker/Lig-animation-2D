# Lig — Estudio de animación 2D

Prototipo inicial de una aplicación web de animación cuadro a cuadro, inspirada en la sencillez de herramientas como ToonSquid. Hecho con HTML, CSS y JavaScript nativos, sin dependencias ni proceso de compilación.

## Ejecutar localmente

Desde la raíz del proyecto, inicia un servidor estático:

```bash
python3 -m http.server 4173 --bind 0.0.0.0
```

Abre `http://localhost:4173` en el navegador. También puedes servir la carpeta con cualquier servidor estático.

## Funciones del prototipo

- Lienzo 16:9 con un ejercicio de animación de 8 fotogramas.
- Dibujo libre, borrador, línea, rectángulo y elipse.
- Selector de color, paleta rápida, grosor y opacidad.
- Línea de tiempo con selección, creación, duplicado y eliminación de fotogramas.
- Reproducción con velocidad ajustable y piel de cebolla.
- Deshacer/rehacer, cuadrícula, zoom y atajos de teclado.
- Exportación del fotograma actual como PNG y guardado del proyecto como JSON.
- Guardado automático local en el navegador.

El proyecto guarda sus datos en el almacenamiento local del navegador. No se suben dibujos a ningún servidor.
