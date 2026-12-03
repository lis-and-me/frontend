# Barbería Booya

El cliente Next.js y la API de FastAPI se publican en el mismo subdominio. PostgreSQL guarda las cuentas, las citas y los avisos. Durante el primer arranque la API crea las tablas, el administrador, cuatro servicios y dos perfiles de barbero de muestra.

## Publicar la demostración en Render

En Render abre **New → Blueprint**, conecta este repositorio y selecciona la rama que contiene `render.yaml`. Revisa que el servicio web y la base de datos muestren **Free**. Aplica la configuración. Cuando el servicio esté **Live**, abre su enlace `onrender.com`.

| Campo | Valor |
| --- | --- |
| Runtime | Docker |
| Build Command | Dejar vacío. Render construye el Dockerfile y este ejecuta `npm ci` y `npm run build` con exportación estática. |
| Start Command / Docker Command | Dejar vacío. El Dockerfile inicia Uvicorn en `0.0.0.0` con el puerto de `PORT`. |
| DATABASE_URL | El Blueprint la toma de la conexión interna de `booya-db`. |
| JWT_SECRET y BOOYA_ADMIN_PASSWORD | Render genera ambos valores. |
| BOOYA_ADMIN_EMAIL | `admin@booya.example` |
| Ruta de salud | `/api/v1/salud` |

El frontend consulta `/api/v1` en el mismo dominio. Se usa la hora de Oaxaca para la agenda. La base gratuita de Render vence 30 días después de crearla.

## Mostrar una cita

1. Abre el enlace del servicio y selecciona **Regístrate aquí**. Crea un cliente de prueba con datos ficticios y un teléfono de diez dígitos.
2. Inicia sesión, selecciona **Corte clásico**, elige un barbero y una fecha de lunes a sábado. Selecciona un horario y pulsa **Confirmar Reservación**.
3. Abre **Mis Citas** para mostrar la confirmación. Si faltan al menos dos horas, puedes cancelar y volver a consultar el horario liberado.
4. Para mostrar la agenda general, inicia sesión como administrador. Su contraseña inicial está en **Environment → BOOYA_ADMIN_PASSWORD** del servicio. La inicialización se ejecuta una sola vez por base. Los perfiles de muestra atienden reservas. Para demostrar el acceso de un barbero, crea uno desde **CRUD Barberos y Horarios** con su propia contraseña y servicios.

## Ejecutar en tu equipo

Desde la raíz, con Node 24, Python 3.12 y una base PostgreSQL accesible:

```sh
npm ci
BOOYA_STATIC_EXPORT=1 NEXT_PUBLIC_API_BASE_URL=/api/v1 npm run build
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
```

Define `DATABASE_URL` con la conexión a tu base, `JWT_SECRET` con una clave aleatoria de al menos 32 caracteres y `BOOYA_ADMIN_PASSWORD` con una contraseña de al menos 12 caracteres para el arranque inicial. Inicia el servicio con `uvicorn api:app --host 0.0.0.0 --port "${PORT:-10000}"`. Abre el puerto elegido en el navegador. El endpoint de salud confirma que la aplicación puede consultar PostgreSQL.
