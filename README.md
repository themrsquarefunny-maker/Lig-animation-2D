# Lig — Estudio de animación 2D

Prototipo de una aplicación de animación 2D cuadro a cuadro, inspirado en la sencillez de herramientas como ToonSquid. La interfaz se adapta a pantallas pequeñas y puede probarse como web o instalarse en Android. Está construido con HTML, CSS, JavaScript, Vite y Capacitor.

## Probar en el navegador

```bash
npm ci
npm run dev
```

Abre la dirección que indique Vite. También puedes ejecutar un servidor estático sobre los archivos del proyecto.

## Probar en Android

Cada push a `main` o a una rama `arena/**`, cada pull request hacia `main` y cada ejecución manual generan un APK de depuración mediante [`.github/workflows/build.yml`](.github/workflows/build.yml).

1. Abre la pestaña **Actions** del repositorio y selecciona **Build Android APK**.
2. Entra al último resultado exitoso y descarga el artefacto **lig-android-debug-apk**.
3. Descomprime el artefacto e instala `app-debug.apk` en el teléfono. Android puede pedir autorización para instalar aplicaciones desde esa fuente.

El APK es una compilación de prueba (debug), no una versión firmada para Google Play. Los artefactos de Actions se conservan durante 14 días.

Para compilar localmente se necesita Node.js 22, JDK 21 y Android SDK (API 35):

```bash
npm ci
npm run android:sync
cd android
./gradlew assembleDebug
```

El APK quedará en `android/app/build/outputs/apk/debug/app-debug.apk`.

## Funciones del prototipo

- Lienzo 16:9 con un ejercicio de animación de 8 fotogramas.
- Dibujo libre, borrador, línea, rectángulo y elipse.
- Selector de color, paleta rápida, grosor y opacidad.
- Línea de tiempo para añadir, duplicar, seleccionar y eliminar fotogramas.
- Reproducción con velocidad ajustable y piel de cebolla.
- Deshacer/rehacer, cuadrícula, zoom y atajos de teclado.
- Exportación del fotograma como PNG y guardado del proyecto como JSON; en Android se abre la hoja de compartir del sistema para guardar o enviar los archivos.
- Guardado automático local en el navegador o en la app.

Los dibujos se guardan localmente en el dispositivo. No se suben a ningún servidor.
