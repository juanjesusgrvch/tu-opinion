# Tu Opinión

Aplicación de páginas de reseñas con filtro inteligente y bandeja de comentarios privados. Usa Next.js 16 App Router, Firebase Authentication, Firestore Admin y Firebase Storage.

## Configuración

1. Copia `.env.example` a `.env.local` y completa la configuración web de Firebase, `ADMIN_EMAIL` y una cuenta de servicio en `FIREBASE_SERVICE_ACCOUNT_JSON` (JSON completo en una línea). La cuenta de servicio se usa solo en el servidor. También se puede usar Application Default Credentials y `FIREBASE_PROJECT_ID`.
2. En Firebase Authentication habilita Google Sign-In y registra el dominio de desarrollo o producción. El correo de Google debe coincidir exactamente con `ADMIN_EMAIL`.
3. Crea Firestore y Storage en el mismo proyecto. Publica `firestore.rules`; antes de publicar `storage.rules`, reemplaza `ADMIN_EMAIL_REPLACE_ME` por el correo configurado en `ADMIN_EMAIL`. Las reglas de Storage restringen las cargas a ese usuario, con imágenes y PDF de hasta 30 MB.
4. Ejecuta `npm install`, `npm run dev` y abre `/admin`.

La página de reseñas está disponible en `/resenas/{slug}`. En el panel puedes configurar un catálogo PDF o una galería de imágenes, además de los datos Wi‑Fi del local. El enlace de comentarios privados se crea desde el panel y usa un token aleatorio de alta entropía. Las consultas y escrituras de Firestore pasan por Route Handlers con Firebase Admin; fondos y catálogos se cargan desde el navegador a Storage con reglas que limitan las escrituras al administrador.

## Verificación

- `npm run typecheck`
- `npm run lint`
