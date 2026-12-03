import os
from contextlib import asynccontextmanager
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

import jwt
import psycopg
from argon2.exceptions import VerificationError
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, StringConstraints

from database import ROOT, connect, hasher, initialize, insert_barber

ZONE = ZoneInfo("America/Mexico_City")
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Email = Annotated[str, StringConstraints(strip_whitespace=True, max_length=254,
                                         pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")]
Password = Annotated[str, Field(min_length=6, max_length=128)]
Phone = Annotated[str, StringConstraints(pattern=r"^[0-9]{10}$")]
Price = Annotated[Decimal, Field(ge=0, max_digits=10, decimal_places=2)]


class Login(BaseModel):
    correo: Email
    password: Password


class Register(Login):
    nombre: Name
    apellidos: Name
    telefono: Phone


class Barber(Register):
    especialidad: Name
    biografia: str = Field(default="", max_length=1000)
    servicios_ids: list[int] = Field(min_length=1, max_length=100)


class Service(BaseModel):
    nombre: Name
    descripcion: str = Field(default="", max_length=1000)
    precio: Price
    duracion_min: int = Field(gt=0, le=480)


class Booking(BaseModel):
    id_servicio: int
    id_barbero: int
    fecha: date
    hora_inicio: str = Field(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")


class RestDay(BaseModel):
    fecha: date
    motivo: str = Field(max_length=250)
    confirmar_afectacion: bool = False


@asynccontextmanager
async def lifespan(app):
    initialize()
    yield


app = FastAPI(title="Barbería Booya", lifespan=lifespan, docs_url=None, redoc_url=None)
api = APIRouter(prefix="/api/v1")


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    field = str(exc.errors()[0]["loc"][-1])
    return JSONResponse({"detail": f"Revisa el campo {field}. Verifica su formato y longitud."}, 422)


@app.exception_handler(psycopg.errors.UniqueViolation)
async def duplicate(request, exc):
    return JSONResponse({"detail": "Ya existe un registro con esos datos."}, 409)


def connection():
    with connect() as db:
        yield db


DB = Annotated[psycopg.Connection, Depends(connection, scope="function")]
credentials = HTTPBearer(auto_error=False)
Token = Annotated[HTTPAuthorizationCredentials | None, Depends(credentials)]
USER_QUERY = """SELECT u.id_usuario, u.nombre, u.apellidos, u.rol, u.correo, b.id_barbero
                FROM usuarios u LEFT JOIN barberos b USING(id_usuario) WHERE u.activo"""


def current_user(db: DB, auth: Token):
    try:
        if not auth:
            raise ValueError
        claims = jwt.decode(auth.credentials, os.environ["JWT_SECRET"], algorithms=["HS256"],
                            options={"require": ["exp", "sub"]})
        user = db.execute(USER_QUERY + " AND u.id_usuario=%s", (int(claims["sub"]),)).fetchone()
        if not user:
            raise ValueError
        return user
    except (jwt.InvalidTokenError, ValueError):
        raise HTTPException(401, "Inicia sesión nuevamente.")


def role(*roles):
    def check(user=Depends(current_user)):
        if user["rol"] not in roles:
            raise HTTPException(403, "Tu cuenta no tiene acceso a esta operación.")
        return user
    return check


User = Annotated[dict, Depends(current_user)]
Client = Annotated[dict, Depends(role("cliente"))]
Staff = Annotated[dict, Depends(role("barbero", "administrador"))]
Admin = Annotated[dict, Depends(role("administrador"))]


@api.get("/salud")
def health(db: DB):
    db.execute("SELECT 1")
    return {"estado": "ok"}


def create_user(db, form, kind):
    return db.execute(
        """INSERT INTO usuarios(nombre,apellidos,correo,telefono,clave_hash,rol)
           VALUES (%s,%s,%s,%s,%s,%s) RETURNING id_usuario""",
        (form.nombre, form.apellidos, form.correo.lower(), form.telefono, hasher.hash(form.password), kind),
    ).fetchone()


@api.post("/auth/registro", status_code=201)
def register(form: Register, db: DB):
    return create_user(db, form, "cliente")


@api.post("/auth/login")
def login(form: Login, db: DB):
    email = form.correo.lower()
    user = db.execute(USER_QUERY + " AND u.correo=%s", (email,)).fetchone()
    saved = db.execute("SELECT clave_hash FROM usuarios WHERE correo=%s", (email,)).fetchone()
    if not user or not saved["clave_hash"]:
        raise HTTPException(401, "Correo o contraseña incorrectos.")
    try:
        hasher.verify(saved["clave_hash"], form.password)
    except VerificationError:
        raise HTTPException(401, "Correo o contraseña incorrectos.")
    expiry = datetime.now(timezone.utc) + timedelta(hours=8)
    token = jwt.encode({"sub": str(user["id_usuario"]), "exp": expiry}, os.environ["JWT_SECRET"], algorithm="HS256")
    return {"access_token": token, "usuario": user}


def service_list(db, only_active):
    return db.execute("""SELECT id_servicio, nombre, descripcion, precio::float8, duracion_min, activo
                         FROM servicios WHERE (NOT %s OR activo) ORDER BY id_servicio""", (only_active,)).fetchall()


@api.get("/servicios")
def services(db: DB, user: User):
    return service_list(db, True)


@api.get("/admin/servicios")
def admin_services(db: DB, admin: Admin):
    return service_list(db, False)


@api.post("/admin/servicios", status_code=201)
def new_service(form: Service, db: DB, admin: Admin):
    return db.execute("""INSERT INTO servicios(nombre,descripcion,precio,duracion_min)
                         VALUES (%s,%s,%s,%s) RETURNING id_servicio""",
                      (form.nombre, form.descripcion, form.precio, form.duracion_min)).fetchone()


def required(row):
    if row is None:
        raise HTTPException(404, "El registro solicitado no existe.")
    return row


@api.put("/admin/servicios/{sid}")
def edit_service(sid: int, form: Service, db: DB, admin: Admin):
    return required(db.execute("""UPDATE servicios SET nombre=%s, descripcion=%s, precio=%s, duracion_min=%s
                                  WHERE id_servicio=%s RETURNING id_servicio""",
                               (form.nombre, form.descripcion, form.precio, form.duracion_min, sid)).fetchone())


@api.patch("/admin/servicios/{sid}/estado")
def toggle_service(sid: int, db: DB, admin: Admin):
    return required(db.execute("UPDATE servicios SET activo=NOT activo WHERE id_servicio=%s RETURNING activo",
                               (sid,)).fetchone())


def barber_list(db, only_active):
    rows = db.execute("""SELECT b.id_barbero, u.nombre || ' ' || u.apellidos AS nombre_completo,
                            u.correo, u.activo, b.especialidad, b.biografia,
                            ARRAY(SELECT id_servicio FROM barbero_servicio bs WHERE bs.id_barbero=b.id_barbero
                                  ORDER BY id_servicio) AS servicios_ids
                         FROM barberos b JOIN usuarios u USING(id_usuario)
                         WHERE (NOT %s OR u.activo) ORDER BY b.id_barbero""", (only_active,)).fetchall()
    if only_active:
        for row in rows:
            del row["correo"]
    return rows


@api.get("/barberos")
def barbers(db: DB, user: User):
    return barber_list(db, True)


@api.get("/admin/barberos")
def admin_barbers(db: DB, admin: Admin):
    return barber_list(db, False)


@api.post("/admin/barberos", status_code=201)
def new_barber(form: Barber, db: DB, admin: Admin):
    ids = sorted(set(form.servicios_ids))
    active = db.execute("SELECT id_servicio FROM servicios WHERE activo AND id_servicio=ANY(%s) FOR SHARE",
                        (ids,)).fetchall()
    if len(active) != len(ids):
        raise HTTPException(422, "Selecciona servicios activos.")
    user = create_user(db, form, "barbero")
    return insert_barber(db, user["id_usuario"], form.especialidad, form.biografia, ids)


@api.get("/admin/usuarios")
def users(db: DB, admin: Admin):
    return db.execute("SELECT id_usuario,nombre,apellidos,correo,rol,activo FROM usuarios ORDER BY id_usuario").fetchall()


@api.patch("/admin/usuarios/{uid}/estado")
def toggle_user(uid: int, db: DB, admin: Admin):
    if uid == admin["id_usuario"]:
        raise HTTPException(409, "Tu propia cuenta debe permanecer activa.")
    return required(db.execute("UPDATE usuarios SET activo=NOT activo WHERE id_usuario=%s RETURNING activo",
                               (uid,)).fetchone())


@api.patch("/admin/barberos/{bid}/estado")
def toggle_barber(bid: int, db: DB, admin: Admin):
    return required(db.execute("""UPDATE usuarios u SET activo=NOT activo FROM barberos b
                                  WHERE b.id_usuario=u.id_usuario AND b.id_barbero=%s RETURNING u.activo""",
                               (bid,)).fetchone())


def clock(minutes):
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def appointment_time(day, minutes):
    return datetime.combine(day, time(minutes // 60, minutes % 60), tzinfo=ZONE)


def available(db, barber, service, day, client_id):
    selected = required(db.execute(
        """SELECT s.nombre,s.precio,s.duracion_min FROM servicios s
           JOIN barbero_servicio bs USING(id_servicio) JOIN barberos b USING(id_barbero)
           JOIN usuarios u USING(id_usuario) WHERE s.id_servicio=%s AND b.id_barbero=%s AND u.activo AND s.activo
           FOR SHARE OF s,u""", (service, barber)
    ).fetchone())
    if day.weekday() == 6 or db.execute("SELECT 1 FROM descansos WHERE id_barbero=%s AND fecha=%s",
                                         (barber, day)).fetchone():
        return selected, [], "Día de descanso. Elige otra fecha."
    occupied = db.execute("""SELECT inicio,fin FROM citas WHERE fecha=%s AND estado!='cancelada'
                             AND (id_barbero=%s OR id_cliente=%s)""", (day, barber, client_id)).fetchall()
    earliest = datetime.now(ZONE) + timedelta(minutes=15)
    duration = selected["duracion_min"]
    slots = [clock(m) for m in range(9 * 60, 19 * 60 - duration + 1, 30)
             if appointment_time(day, m) >= earliest and
             all(m + duration <= slot["inicio"] or slot["fin"] <= m for slot in occupied)]
    return selected, slots, "Selecciona un horario." if slots else "Sin horarios disponibles para esta fecha."


@api.get("/disponibilidad")
def availability(id_barbero: int, id_servicio: int, fecha: date, db: DB, user: User):
    _, slots, message = available(db, id_barbero, id_servicio, fecha, user["id_usuario"])
    return {"horarios_disponibles": slots, "mensaje": message}


def lock_barber(db, barber):
    required(db.execute("SELECT id_barbero FROM barberos WHERE id_barbero=%s FOR UPDATE", (barber,)).fetchone())


def notify(db, user, message):
    db.execute("INSERT INTO notificaciones(id_usuario,mensaje) VALUES (%s,%s)", (user, message))


@api.post("/citas", status_code=201)
def book(form: Booking, db: DB, client: Client):
    # En READ COMMITTED, el segundo intento ve la reserva del primero tras adquirir los bloqueos.
    lock_barber(db, form.id_barbero)
    db.execute("SELECT id_usuario FROM usuarios WHERE id_usuario=%s FOR UPDATE", (client["id_usuario"],))
    service, slots, _ = available(db, form.id_barbero, form.id_servicio, form.fecha, client["id_usuario"])
    if form.hora_inicio not in slots:
        raise HTTPException(409, "El horario ya no está disponible. Selecciona otro.")
    h, m = map(int, form.hora_inicio.split(":"))
    start = h * 60 + m
    row = db.execute("""INSERT INTO citas(id_cliente,id_servicio,id_barbero,fecha,inicio,fin,nombre_servicio,precio)
                        VALUES (%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id_cita""",
                     (client["id_usuario"], form.id_servicio, form.id_barbero, form.fecha, start,
                      start + service["duracion_min"], service["nombre"], service["precio"])).fetchone()
    notify(db, client["id_usuario"], f"Cita confirmada para el {form.fecha} a las {form.hora_inicio}.")
    return row


def cancellable(row):
    return row["estado"] == "confirmada" and appointment_time(row["fecha"], row["inicio"]) >= datetime.now(ZONE) + timedelta(hours=2)


CITAS_QUERY = """SELECT c.id_cita,c.fecha,c.inicio,c.fin,c.estado,c.nombre_servicio AS servicio,c.precio::float8,
                  bu.nombre || ' ' || bu.apellidos AS barbero, u.nombre || ' ' || u.apellidos AS cliente,u.telefono
                  FROM citas c JOIN usuarios u ON u.id_usuario=c.id_cliente JOIN barberos b USING(id_barbero)
                  JOIN usuarios bu ON bu.id_usuario=b.id_usuario"""


def format_bookings(rows):
    for row in rows:
        row["puede_cancelar"] = cancellable(row)
        row["hora_inicio"] = clock(row.pop("inicio"))
        row["hora_fin"] = clock(row.pop("fin"))
    return rows


@api.get("/citas/mias")
def my_bookings(db: DB, client: Client):
    return format_bookings(db.execute(CITAS_QUERY + " WHERE c.id_cliente=%s ORDER BY fecha DESC,inicio",
                                      (client["id_usuario"],)).fetchall())


@api.get("/agenda")
def agenda(db: DB, staff: Staff, fecha: date | None = None):
    return format_bookings(db.execute(CITAS_QUERY + """ WHERE (%s::date IS NULL OR c.fecha=%s)
               AND (%s::integer IS NULL OR c.id_barbero=%s) ORDER BY c.fecha,c.inicio""",
               (fecha, fecha, staff["id_barbero"], staff["id_barbero"])).fetchall())


@api.patch("/citas/{cid}/cancelar")
def cancel(cid: int, db: DB, client: Client):
    row = required(db.execute("SELECT * FROM citas WHERE id_cita=%s AND id_cliente=%s FOR UPDATE",
                              (cid, client["id_usuario"])).fetchone())
    if not cancellable(row):
        raise HTTPException(409, "Solo puedes cancelar una cita confirmada con al menos dos horas de anticipación.")
    db.execute("UPDATE citas SET estado='cancelada' WHERE id_cita=%s", (cid,))
    notify(db, row["id_cliente"], f"Cita cancelada para el {row['fecha']} a las {clock(row['inicio'])}.")
    return {"estado": "cancelada"}


@api.patch("/citas/{cid}/estado")
def change_status(cid: int, estado: Literal["completada", "cancelada"], db: DB, staff: Staff):
    row = required(db.execute("""SELECT * FROM citas WHERE id_cita=%s AND (%s::integer IS NULL OR id_barbero=%s)
                                 FOR UPDATE""", (cid, staff["id_barbero"], staff["id_barbero"])).fetchone())
    if row["estado"] != "confirmada":
        raise HTTPException(409, "La cita ya cambió de estado.")
    db.execute("UPDATE citas SET estado=%s WHERE id_cita=%s", (estado, cid))
    notify(db, row["id_cliente"], f"Cita {estado} del {row['fecha']} a las {clock(row['inicio'])}.")
    return {"estado": estado}


@api.post("/admin/barberos/{bid}/descansos")
def rest_day(bid: int, form: RestDay, db: DB, admin: Admin):
    if form.fecha < datetime.now(ZONE).date():
        raise HTTPException(422, "Selecciona la fecha de hoy o una futura.")
    lock_barber(db, bid)
    bookings = db.execute("""SELECT id_cliente,inicio FROM citas WHERE id_barbero=%s AND fecha=%s
                             AND estado='confirmada' FOR UPDATE""", (bid, form.fecha)).fetchall()
    if bookings and not form.confirmar_afectacion:
        raise HTTPException(409, f"Confirma la cancelación de {len(bookings)} cita(s) y el aviso a sus clientes.")
    db.execute("""INSERT INTO descansos VALUES (%s,%s,%s)
                  ON CONFLICT (id_barbero,fecha) DO UPDATE SET motivo=excluded.motivo""",
               (bid, form.fecha, form.motivo))
    db.execute("""UPDATE citas SET estado='cancelada' WHERE id_barbero=%s AND fecha=%s AND estado='confirmada'""",
               (bid, form.fecha))
    for booking in bookings:
        notify(db, booking["id_cliente"], f"Tu cita del {form.fecha} a las {clock(booking['inicio'])} fue cancelada por descanso. Puedes reservar otra.")
    return {"notificados": len(bookings)}


@api.get("/notificaciones")
def notifications(db: DB, user: User):
    return db.execute("""SELECT id_notificacion,mensaje FROM notificaciones WHERE id_usuario=%s
                         ORDER BY id_notificacion DESC LIMIT 50""", (user["id_usuario"],)).fetchall()


@api.get("/admin/reportes")
def reports(fecha_inicio: date, fecha_fin: date, db: DB, admin: Admin, id_barbero: int | None = None):
    if fecha_fin < fecha_inicio:
        raise HTTPException(422, "La fecha final debe ser igual o posterior a la inicial.")
    rows = db.execute("""SELECT b.id_barbero,u.nombre || ' ' || u.apellidos AS barbero,
                         count(c.id_cita) AS total,
                         count(*) FILTER (WHERE c.estado='completada') AS completadas,
                         count(*) FILTER (WHERE c.estado='cancelada') AS canceladas,
                         count(*) FILTER (WHERE c.estado='confirmada') AS programadas,
                         coalesce(sum(c.precio) FILTER (WHERE c.estado='completada'),0) AS ingresos
                         FROM barberos b JOIN usuarios u USING(id_usuario)
                         LEFT JOIN citas c ON c.id_barbero=b.id_barbero AND c.fecha BETWEEN %s AND %s
                         WHERE (%s::int IS NULL OR b.id_barbero=%s)
                         GROUP BY b.id_barbero,u.id_usuario ORDER BY b.id_barbero""",
                      (fecha_inicio, fecha_fin, id_barbero, id_barbero)).fetchall()
    totals = {key: sum(r[key] for r in rows) for key in ("total", "completadas", "canceladas", "programadas", "ingresos")}
    totals["ingresos"] = float(totals["ingresos"])
    for row in rows:
        row["ingresos"] = float(row["ingresos"])
    return {"por_barbero": rows, "totales": totals}


app.include_router(api)
app.mount("/", StaticFiles(directory=ROOT / "out", html=True), name="interfaz")
