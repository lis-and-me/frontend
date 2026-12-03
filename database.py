import os
from pathlib import Path

import psycopg
from argon2 import PasswordHasher
from psycopg.rows import dict_row

ROOT = Path(__file__).resolve().parent
# Ajustes de Argon2id adecuados para el servicio gratuito y sus inicios de sesión concurrentes.
hasher = PasswordHasher(memory_cost=19456, time_cost=2, parallelism=1)


def connect():
    return psycopg.connect(os.environ["DATABASE_URL"], row_factory=dict_row, connect_timeout=10)


def initialize():
    if len(os.environ.get("JWT_SECRET", "")) < 32:
        raise RuntimeError("Configura JWT_SECRET con al menos 32 caracteres.")
    with connect() as db:
        db.execute("SELECT pg_advisory_xact_lock(72890403)")
        db.execute((ROOT / "schema.sql").read_text())
        first = db.execute(
            "INSERT INTO inicializaciones VALUES (1) ON CONFLICT DO NOTHING RETURNING version"
        ).fetchone()
        if first:
            seed_catalog(db)
        if not db.execute("SELECT 1 FROM usuarios WHERE rol='administrador'").fetchone():
            password = os.environ.get("BOOYA_ADMIN_PASSWORD", "")
            if len(password) < 12:
                raise RuntimeError("Configura BOOYA_ADMIN_PASSWORD con al menos 12 caracteres.")
            email = os.environ.get("BOOYA_ADMIN_EMAIL", "admin@booya.example").strip().lower()
            db.execute(
                """INSERT INTO usuarios (nombre,apellidos,correo,clave_hash,rol)
                   VALUES ('Administración','Booya',%s,%s,'administrador')""",
                (email, hasher.hash(password)),
            )


def seed_catalog(db):
    services = [
        ("Corte clásico", "Corte tradicional con lavado y peinado.", 180, 30),
        ("Arreglo de barba", "Perfilado de barba con toalla caliente.", 150, 30),
        ("Afeitado tradicional", "Afeitado completo con espuma y bálsamo.", 160, 30),
        ("Paquete Booya Completo", "Corte, arreglo de barba y mascarilla facial.", 300, 60),
    ]
    ids = []
    for service in services:
        row = db.execute(
            """INSERT INTO servicios (nombre,descripcion,precio,duracion_min)
               VALUES (%s,%s,%s,%s) RETURNING id_servicio""", service
        ).fetchone()
        ids.append(row["id_servicio"])
    for name, email, specialty, indices in [
        ("Alex", "alex@booya.example", "Corte clásico y barba", [0, 1, 3]),
        ("Dani", "dani@booya.example", "Corte, barba y afeitado", [0, 1, 2, 3]),
    ]:
        user = db.execute(
            """INSERT INTO usuarios (nombre,apellidos,correo,rol)
               VALUES (%s,'Booya',%s,'barbero') RETURNING id_usuario""", (name, email)
        ).fetchone()
        insert_barber(db, user["id_usuario"], specialty, "Barbero de demostración.", [ids[i] for i in indices])


def insert_barber(db, user_id, specialty, bio, service_ids):
    row = db.execute(
        """INSERT INTO barberos (id_usuario,especialidad,biografia)
           VALUES (%s,%s,%s) RETURNING id_barbero""", (user_id, specialty, bio)
    ).fetchone()
    with db.cursor() as cur:
        cur.executemany("INSERT INTO barbero_servicio VALUES (%s,%s)",
                        [(row["id_barbero"], s) for s in service_ids])
    return row
