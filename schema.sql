CREATE TABLE IF NOT EXISTS usuarios (
    id_usuario serial PRIMARY KEY,
    nombre text NOT NULL,
    apellidos text NOT NULL,
    correo text NOT NULL UNIQUE,
    telefono text NOT NULL DEFAULT '',
    clave_hash text,
    rol text NOT NULL CHECK (rol IN ('cliente', 'barbero', 'administrador')),
    activo boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS servicios (
    id_servicio serial PRIMARY KEY,
    nombre text NOT NULL UNIQUE,
    descripcion text NOT NULL,
    precio numeric(10,2) NOT NULL CHECK (precio >= 0),
    duracion_min integer NOT NULL CHECK (duracion_min BETWEEN 1 AND 480),
    activo boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS barberos (
    id_barbero serial PRIMARY KEY,
    id_usuario integer UNIQUE NOT NULL REFERENCES usuarios,
    especialidad text NOT NULL,
    biografia text NOT NULL
);
CREATE TABLE IF NOT EXISTS barbero_servicio (
    id_barbero integer REFERENCES barberos,
    id_servicio integer REFERENCES servicios,
    PRIMARY KEY (id_barbero, id_servicio)
);
CREATE TABLE IF NOT EXISTS descansos (
    id_barbero integer REFERENCES barberos,
    fecha date NOT NULL,
    motivo text NOT NULL,
    PRIMARY KEY (id_barbero, fecha)
);
CREATE TABLE IF NOT EXISTS citas (
    id_cita serial PRIMARY KEY,
    id_cliente integer NOT NULL REFERENCES usuarios,
    id_servicio integer NOT NULL REFERENCES servicios,
    id_barbero integer NOT NULL REFERENCES barberos,
    fecha date NOT NULL,
    inicio integer NOT NULL,
    fin integer NOT NULL CHECK (fin > inicio AND fin <= 1440),
    nombre_servicio text NOT NULL,
    precio numeric(10,2) NOT NULL,
    estado text NOT NULL DEFAULT 'confirmada' CHECK (estado IN ('confirmada','completada','cancelada'))
);
CREATE INDEX IF NOT EXISTS citas_barbero_dia ON citas (id_barbero, fecha);
CREATE INDEX IF NOT EXISTS citas_cliente ON citas (id_cliente, fecha);
CREATE TABLE IF NOT EXISTS notificaciones (
    id_notificacion serial PRIMARY KEY,
    id_usuario integer NOT NULL REFERENCES usuarios,
    mensaje text NOT NULL
);
CREATE INDEX IF NOT EXISTS avisos_usuario ON notificaciones (id_usuario, id_notificacion);
CREATE TABLE IF NOT EXISTS inicializaciones (version integer PRIMARY KEY);
