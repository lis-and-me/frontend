"use client";

import React, { useEffect, useState } from "react";

const API = (process.env.NEXT_PUBLIC_API_BASE_URL || "/api/v1").replace(/\/+$/, "");

interface UsuarioSesion {
  id_usuario: number;
  nombre: string;
  apellidos: string;
  correo: string;
  rol: "cliente" | "barbero" | "administrador";
  id_barbero?: number | null;
}

export default function BooyaApp() {
  const [token, setToken] = useState<string | null>(null);
  const [usuario, setUsuario] = useState<UsuarioSesion | null>(null);
  const [modoAuth, setModoAuth] = useState<"login" | "registro">("login");
  const [vista, setVista] = useState<string>("reservar");
  const [alerta, setAlerta] = useState<{ tipo: "ok" | "err"; texto: string } | null>(null);

  // Formularios Auth
  const [correo, setCorreo] = useState("");
  const [password, setPassword] = useState("");
  const [regForm, setRegForm] = useState({ nombre: "", apellidos: "", correo: "", telefono: "", password: "" });

  // Estados de Datos
  const [servicios, setServicios] = useState<any[]>([]);
  const [barberos, setBarberos] = useState<any[]>([]);
  const [usuarios, setUsuarios] = useState<any[]>([]);
  const [misCitas, setMisCitas] = useState<any[]>([]);
  const [agenda, setAgenda] = useState<any[]>([]);
  const [reporte, setReporte] = useState<any>(null);
  const [notificaciones, setNotificaciones] = useState<any[]>([]);

  // Proceso Reservar Cita
  const [selServicio, setSelServicio] = useState<number | null>(null);
  const [selBarbero, setSelBarbero] = useState<number | null>(null);
  const [selFecha, setSelFecha] = useState("");
  const [slots, setSlots] = useState<string[]>([]);
  const [msgSlots, setMsgSlots] = useState<string>("");
  const [selHora, setSelHora] = useState<string | null>(null);

  // CRUD 1: Servicios
  const [srvEditId, setSrvEditId] = useState<number | null>(null);
  const [srvForm, setSrvForm] = useState({ nombre: "", descripcion: "", precio: "180", duracion_min: "30" });

  // CRUD 2: Barberos y Descansos
  const [barbForm, setBarbForm] = useState({
    nombre: "", apellidos: "", correo: "", telefono: "", password: "", especialidad: "", biografia: "", servicios_ids: [] as number[],
  });
  const [descansoForm, setDescansoForm] = useState({ id_barbero: 1, fecha: "", motivo: "Descanso programado" });

  // Filtros Agenda y Reporte
  const [filtroFechaAgenda, setFiltroFechaAgenda] = useState<string>("");
  const [repInicio, setRepInicio] = useState("");
  const [repFin, setRepFin] = useState("");
  const [repBarbero, setRepBarbero] = useState<string>("");

  const notificar = (texto: string, tipo: "ok" | "err" = "ok") => {
    setAlerta({ texto, tipo });
    setTimeout(() => setAlerta(null), 5000);
  };

  const apiFetch = async (path: string, opts: RequestInit = {}) => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(`${API}${path}`, { ...opts, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.detail || "Error en la operación.");
    return data;
  };

  // --- AUTH ---
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const data = await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ correo, password }),
      });
      const now = Date.now();
      const day = 86_400_000;
      const localDay = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit",
      });
      const tomorrow = new Date(localDay.format(now + day) + "T12:00:00Z");
      if (tomorrow.getUTCDay() === 0) tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      setSelFecha(tomorrow.toISOString().slice(0, 10));
      setRepInicio(localDay.format(now - 7 * day));
      setRepFin(localDay.format(now + 7 * day));
      setToken(data.access_token);
      setUsuario(data.usuario);
      if (data.usuario.rol === "administrador") setVista("reportes");
      else if (data.usuario.rol === "barbero") setVista("agenda");
      else setVista("reservar");
      notificar(`Bienvenido, ${data.usuario.nombre} (${data.usuario.rol.toUpperCase()})`);
    } catch (err: any) {
      notificar(err.message, "err");
    }
  };

  const handleRegistro = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/auth/registro", { method: "POST", body: JSON.stringify(regForm) });
      notificar("Cuenta creada correctamente. Ahora puedes iniciar sesión.");
      setCorreo(regForm.correo);
      setPassword(regForm.password);
      setModoAuth("login");
    } catch (err: any) {
      notificar(err.message, "err");
    }
  };

  const cerrarSesion = () => {
    setToken(null);
    setUsuario(null);
    setAlerta(null);
    setSelServicio(null);
    setSelBarbero(null);
    setSelHora(null);
    setSlots([]);
    setNotificaciones([]);
    setAgenda([]);
    setMisCitas([]);
    setReporte(null);
    setUsuarios([]);
    setPassword("");
    setRegForm({ nombre: "", apellidos: "", correo: "", telefono: "", password: "" });
  };

  // --- CARGA DE DATOS POR VISTA ---
  useEffect(() => {
    if (!token || !usuario) return;
    apiFetch("/notificaciones").then(setNotificaciones).catch(() => {});

    if (vista === "reservar") {
      apiFetch("/servicios").then(setServicios);
      apiFetch("/barberos").then(setBarberos);
    } else if (vista === "mis-citas") {
      apiFetch("/citas/mias").then(setMisCitas);
    } else if (vista === "crud-servicios") {
      apiFetch("/admin/servicios").then(setServicios);
    } else if (vista === "crud-barberos") {
      apiFetch("/admin/barberos").then(setBarberos);
      apiFetch("/servicios").then(setServicios);
    } else if (vista === "usuarios") {
      apiFetch("/admin/usuarios").then(setUsuarios);
    } else if (vista === "agenda") {
      const q = filtroFechaAgenda ? `?fecha=${filtroFechaAgenda}` : "";
      apiFetch(`/agenda${q}`).then(setAgenda);
    } else if (vista === "reportes") {
      apiFetch("/barberos").then(setBarberos);
      const qBar = repBarbero ? `&id_barbero=${repBarbero}` : "";
      apiFetch(`/admin/reportes?fecha_inicio=${repInicio}&fecha_fin=${repFin}${qBar}`).then(setReporte);
    }
  }, [token, usuario, vista, filtroFechaAgenda, repInicio, repFin, repBarbero]);

  // Consultar disponibilidad dinámica en proceso de reserva
  useEffect(() => {
    let vigente = true;
    setSlots([]);
    setSelHora(null);
    setMsgSlots("");
    if (token && vista === "reservar" && selServicio && selBarbero && selFecha) {
      apiFetch(`/disponibilidad?id_barbero=${selBarbero}&id_servicio=${selServicio}&fecha=${selFecha}`)
        .then((d) => {
          if (!vigente) return;
          setSlots(d.horarios_disponibles);
          setMsgSlots(d.mensaje);
        })
        .catch((err) => { if (vigente) setMsgSlots(err.message); });
    }
    return () => { vigente = false; };
  }, [token, vista, selServicio, selBarbero, selFecha]);

  // --- ACCIONES PROCESO CITAS ---
  const confirmarCita = async () => {
    if (!selServicio || !selBarbero || !selFecha || !selHora) return;
    try {
      await apiFetch("/citas", {
        method: "POST",
        body: JSON.stringify({ id_servicio: selServicio, id_barbero: selBarbero, fecha: selFecha, hora_inicio: selHora }),
      });
      notificar("¡Cita reservada y confirmada!");
      setSelHora(null);
      setVista("mis-citas");
    } catch (err: any) {
      notificar(err.message, "err");
    }
  };

  const cancelarCita = async (id: number) => {
    try {
      await apiFetch(`/citas/${id}/cancelar`, { method: "PATCH" });
      notificar("Cita cancelada y horario liberado.");
      setMisCitas(await apiFetch("/citas/mias"));
    } catch (err: any) {
      notificar(err.message, "err");
    }
  };

  // --- ACCIONES CRUD 1: SERVICIOS ---
  const guardarServicio = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        nombre: srvForm.nombre,
        descripcion: srvForm.descripcion,
        precio: parseFloat(srvForm.precio),
        duracion_min: parseInt(srvForm.duracion_min, 10),
      };
      if (srvEditId) {
        await apiFetch(`/admin/servicios/${srvEditId}`, { method: "PUT", body: JSON.stringify(payload) });
        notificar("Servicio actualizado.");
      } else {
        await apiFetch("/admin/servicios", { method: "POST", body: JSON.stringify(payload) });
        notificar("Servicio creado.");
      }
      setSrvEditId(null);
      setSrvForm({ nombre: "", descripcion: "", precio: "180", duracion_min: "30" });
      setServicios(await apiFetch("/admin/servicios"));
    } catch (err: any) {
      notificar(err.message, "err");
    }
  };

  const toggleServicio = async (id: number) => {
    await apiFetch(`/admin/servicios/${id}/estado`, { method: "PATCH" });
    setServicios(await apiFetch("/admin/servicios"));
    notificar("Estado del servicio actualizado (baja lógica).");
  };

  // --- ACCIONES CRUD 2: BARBEROS Y DESCANSOS ---
  const crearBarbero = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (!barbForm.servicios_ids.length) throw new Error("Selecciona al menos un servicio.");
      await apiFetch("/admin/barberos", { method: "POST", body: JSON.stringify(barbForm) });
      notificar("Barbero dado de alta con jornada semanal Lunes-Sábado.");
      setBarbForm({ nombre: "", apellidos: "", correo: "", telefono: "", password: "", especialidad: "", biografia: "", servicios_ids: [] as number[] });
      setBarberos(await apiFetch("/admin/barberos"));
    } catch (err: any) {
      notificar(err.message, "err");
    }
  };

  const registrarDescanso = async (e: React.FormEvent, confirmar = false) => {
    e.preventDefault();
    try {
      const res = await apiFetch(`/admin/barberos/${descansoForm.id_barbero}/descansos`, {
        method: "POST",
        body: JSON.stringify({ ...descansoForm, confirmar_afectacion: confirmar }),
      });
      notificar(`Descanso registrado. Clientes notificados: ${res.notificados}`);
      setBarberos(await apiFetch("/admin/barberos"));
    } catch (err: any) {
      if (err.message.includes("Confirma")) {
        if (window.confirm(err.message)) registrarDescanso(e, true);
      } else {
        notificar(err.message, "err");
      }
    }
  };

  const exportarCSV = () => {
    if (!reporte) return;
    const filas = [
      ["Barbero", "Total Citas", "Completadas", "Programadas", "Canceladas", "Ingresos MXN"],
      ...reporte.por_barbero.map((b: any) => [b.barbero, b.total, b.completadas, b.programadas, b.canceladas, b.ingresos]),
    ];
    const csv = filas.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reporte_booya_${repInicio}_${repFin}.csv`;
    a.click();
  };

  // --- PANTALLA LOGIN / REGISTRO ---
  if (!usuario) {
    return (
      <main className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 p-8 shadow-2xl">
          <div className="mb-6 text-center">
            <span className="inline-block rounded-full bg-amber-600/20 px-3 py-1 text-xs font-semibold text-amber-400">
              BARBERÍA BOOYA — SISTEMA WEB
            </span>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">
              {modoAuth === "login" ? "Iniciar Sesión" : "Registro de Cliente"}
            </h1>
          </div>

          {alerta && (
            <div className={`mb-4 rounded-lg p-3 text-sm ${alerta.tipo === "ok" ? "bg-emerald-950 text-emerald-300 border border-emerald-800" : "bg-red-950 text-red-300 border border-red-800"}`}>
              {alerta.texto}
            </div>
          )}

          {modoAuth === "login" ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Correo electrónico</label>
                <input type="email" required value={correo} onChange={(e) => setCorreo(e.target.value)}
                  className="w-full rounded-lg bg-zinc-800 border border-zinc-700 px-3.5 py-2.5 text-sm focus:border-amber-500 outline-none" />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Contraseña</label>
                <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg bg-zinc-800 border border-zinc-700 px-3.5 py-2.5 text-sm focus:border-amber-500 outline-none" />
              </div>
              <button type="submit" className="w-full rounded-lg bg-amber-600 hover:bg-amber-500 py-2.5 text-sm font-semibold text-white transition">
                Entrar al Sistema
              </button>

            </form>
          ) : (
            <form onSubmit={handleRegistro} className="space-y-3">
              <input placeholder="Nombre(s)" required value={regForm.nombre} onChange={(e) => setRegForm({ ...regForm, nombre: e.target.value })}
                className="w-full rounded-lg bg-zinc-800 border border-zinc-700 px-3 py-2 text-sm" />
              <input placeholder="Apellidos" required value={regForm.apellidos} onChange={(e) => setRegForm({ ...regForm, apellidos: e.target.value })}
                className="w-full rounded-lg bg-zinc-800 border border-zinc-700 px-3 py-2 text-sm" />
              <input type="email" placeholder="Correo electrónico" required value={regForm.correo} onChange={(e) => setRegForm({ ...regForm, correo: e.target.value })}
                className="w-full rounded-lg bg-zinc-800 border border-zinc-700 px-3 py-2 text-sm" />
              <input placeholder="Teléfono (10 dígitos)" required value={regForm.telefono} onChange={(e) => setRegForm({ ...regForm, telefono: e.target.value })}
                className="w-full rounded-lg bg-zinc-800 border border-zinc-700 px-3 py-2 text-sm" />
              <input type="password" placeholder="Contraseña (mín. 6 caracteres)" required value={regForm.password} onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                className="w-full rounded-lg bg-zinc-800 border border-zinc-700 px-3 py-2 text-sm" />
              <button type="submit" className="w-full rounded-lg bg-amber-600 hover:bg-amber-500 py-2.5 text-sm font-semibold text-white">
                Crear Cuenta
              </button>
            </form>
          )}

          <button onClick={() => setModoAuth(modoAuth === "login" ? "registro" : "login")}
            className="mt-4 w-full text-center text-xs text-zinc-400 hover:text-amber-400">
            {modoAuth === "login" ? "¿No tienes cuenta? Regístrate aquí" : "¿Ya tienes cuenta? Inicia sesión"}
          </button>
        </div>
      </main>
    );
  }

  // --- PANEL PRINCIPAL POR ROL ---
  const menusPorRol: Record<string, { id: string; label: string }[]> = {
    cliente: [
      { id: "reservar", label: "Reservar Cita (Proceso)" },
      { id: "mis-citas", label: "Mis Citas" },
    ],
    barbero: [
      { id: "agenda", label: "Mi Agenda Diaria" },
    ],
    administrador: [
      { id: "reportes", label: "Reporte Financiero" },
      { id: "agenda", label: "Agenda General" },
      { id: "crud-servicios", label: "CRUD Servicios" },
      { id: "crud-barberos", label: "CRUD Barberos y Horarios" },
      { id: "usuarios", label: "Roles y Usuarios" },
    ],
  };

  return (
    <div className="min-h-screen bg-zinc-100 text-zinc-900">
      {/* Barra Superior */}
      <header className="bg-zinc-950 text-white shadow">
        <div className="mx-auto max-w-7xl px-4 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="font-bold text-lg tracking-wide text-amber-500">BARBERÍA BOOYA</span>
            <span className="rounded bg-zinc-800 px-2.5 py-0.5 text-xs uppercase text-zinc-300 border border-zinc-700">
              Rol: {usuario.rol}
            </span>
          </div>

          <nav className="flex flex-wrap gap-2">
            {menusPorRol[usuario.rol].map((m) => (
              <button key={m.id} onClick={() => setVista(m.id)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${vista === m.id ? "bg-amber-600 text-white" : "text-zinc-300 hover:bg-zinc-800"}`}>
                {m.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-4 text-sm">
            <span className="text-zinc-300">{usuario.nombre} {usuario.apellidos}</span>
            <button onClick={cerrarSesion} className="rounded bg-red-600/20 border border-red-700 px-3 py-1 text-xs text-red-300 hover:bg-red-600 hover:text-white">
              Salir
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl p-6 space-y-6">
        {alerta && (
          <div className={`rounded-xl p-4 text-sm font-medium shadow-sm ${alerta.tipo === "ok" ? "bg-emerald-100 text-emerald-900 border border-emerald-300" : "bg-red-100 text-red-900 border border-red-300"}`}>
            {alerta.texto}
          </div>
        )}

        {/* VISTA CLIENTE: PROCESO RESERVAR CITA */}
        {vista === "reservar" && (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-6">
              <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
                <h2 className="text-lg font-bold mb-3">1. Selecciona el Servicio</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {servicios.map((s) => (
                    <button key={s.id_servicio} onClick={() => { setSelServicio(s.id_servicio); setSelBarbero(null); }}
                      className={`rounded-lg border p-4 text-left transition ${selServicio === s.id_servicio ? "border-amber-600 bg-amber-50 ring-2 ring-amber-600/30" : "border-zinc-200 hover:border-zinc-400"}`}>
                      <div className="flex justify-between font-bold">
                        <span>{s.nombre}</span>
                        <span className="text-amber-700">${s.precio}</span>
                      </div>
                      <p className="text-xs text-zinc-500 mt-1">{s.descripcion}</p>
                      <span className="inline-block mt-2 text-xs font-medium text-zinc-700">Duración: {s.duracion_min} min</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
                <h2 className="text-lg font-bold mb-3">2. Selecciona el Barbero</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {barberos.filter((b) => !selServicio || b.servicios_ids.includes(selServicio)).map((b) => (
                    <button key={b.id_barbero} onClick={() => setSelBarbero(b.id_barbero)}
                      className={`rounded-lg border p-4 text-left transition ${selBarbero === b.id_barbero ? "border-amber-600 bg-amber-50 ring-2 ring-amber-600/30" : "border-zinc-200 hover:border-zinc-400"}`}>
                      <div className="font-bold">{b.nombre_completo}</div>
                      <div className="text-xs text-amber-700 font-medium">{b.especialidad}</div>
                      <p className="text-xs text-zinc-500 mt-1">{b.biografia}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
                <h2 className="text-lg font-bold mb-3">3. Fecha y Horario Disponible (Sin Traslapes)</h2>
                <input type="date" value={selFecha} onChange={(e) => setSelFecha(e.target.value)}
                  className="mb-4 rounded-lg border border-zinc-300 px-3 py-2 text-sm" />
                {selServicio && selBarbero ? (
                  <div>
                    <p className="text-xs text-zinc-500 mb-3">{msgSlots}</p>
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                      {slots.map((h) => (
                        <button key={h} onClick={() => setSelHora(h)}
                          className={`rounded-lg border py-2 text-sm font-medium ${selHora === h ? "bg-amber-600 text-white border-amber-600" : "bg-white hover:bg-amber-50 border-zinc-300"}`}>
                          {h}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-zinc-500">Elige primero un servicio y un barbero.</p>
                )}
              </div>
            </div>

            <div className="space-y-6">
              <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
                <h2 className="text-lg font-bold mb-3">4. Resumen de Reservación</h2>
                {selServicio && selBarbero && selHora ? (
                  <div className="space-y-3 text-sm">
                    <p><strong>Servicio:</strong> {servicios.find((s) => s.id_servicio === selServicio)?.nombre}</p>
                    <p><strong>Barbero:</strong> {barberos.find((b) => b.id_barbero === selBarbero)?.nombre_completo}</p>
                    <p><strong>Fecha:</strong> {selFecha}</p>
                    <p><strong>Hora de inicio:</strong> {selHora} hrs</p>
                    <p className="text-xs text-zinc-500">Política RN-05: Puedes cancelar en línea hasta 2 horas antes de tu cita.</p>
                    <button onClick={confirmarCita} className="w-full rounded-lg bg-amber-600 hover:bg-amber-700 py-2.5 text-white font-semibold">
                      Confirmar Reservación
                    </button>
                  </div>
                ) : (
                  <p className="text-sm text-zinc-500">Completa los pasos para habilitar la confirmación.</p>
                )}
              </div>

              <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
                <h3 className="font-bold text-sm mb-2">Notificaciones Recientes ({notificaciones.length})</h3>
                <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
                  {notificaciones.map((n) => (
                    <div key={n.id_notificacion} className="rounded bg-zinc-50 p-2.5 border border-zinc-200">
                      {n.mensaje}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VISTA CLIENTE: MIS CITAS */}
        {vista === "mis-citas" && (
          <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
            <h2 className="text-xl font-bold mb-4">Mis Citas Programadas e Historial</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-zinc-50 text-xs uppercase text-zinc-600">
                  <tr>
                    <th className="p-3">Fecha</th>
                    <th className="p-3">Horario</th>
                    <th className="p-3">Servicio</th>
                    <th className="p-3">Barbero</th>
                    <th className="p-3">Precio</th>
                    <th className="p-3">Estado</th>
                    <th className="p-3">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {misCitas.map((c) => (
                    <tr key={c.id_cita}>
                      <td className="p-3 font-medium">{c.fecha}</td>
                      <td className="p-3">{c.hora_inicio} - {c.hora_fin}</td>
                      <td className="p-3">{c.servicio}</td>
                      <td className="p-3">{c.barbero}</td>
                      <td className="p-3 font-semibold">${c.precio}</td>
                      <td className="p-3">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          c.estado === "confirmada" ? "bg-sky-100 text-sky-800" :
                          c.estado === "completada" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
                        }`}>{c.estado}</span>
                      </td>
                      <td className="p-3">
                        {c.puede_cancelar ? (
                          <button onClick={() => cancelarCita(c.id_cita)} className="text-red-600 hover:underline text-xs font-medium">
                            Cancelar Cita
                          </button>
                        ) : (
                          <span className="text-xs text-zinc-400">No modificable</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* VISTA BARBERO / ADMIN: AGENDA OPERATIVA */}
        {vista === "agenda" && (
          <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <h2 className="text-xl font-bold">Agenda Operativa de Citas</h2>
              <div className="flex items-center gap-2">
                <input type="date" value={filtroFechaAgenda} onChange={(e) => setFiltroFechaAgenda(e.target.value)}
                  className="rounded border px-3 py-1.5 text-sm" />
                {filtroFechaAgenda && (
                  <button onClick={() => setFiltroFechaAgenda("")} className="text-xs text-amber-700 underline">Ver todas</button>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-zinc-50 text-xs uppercase text-zinc-600">
                  <tr>
                    <th className="p-3">Fecha</th>
                    <th className="p-3">Horario</th>
                    <th className="p-3">Cliente</th>
                    <th className="p-3">Servicio</th>
                    <th className="p-3">Barbero</th>
                    <th className="p-3">Estado</th>
                    <th className="p-3">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {agenda.map((c) => (
                    <tr key={c.id_cita}>
                      <td className="p-3">{c.fecha}</td>
                      <td className="p-3 font-medium">{c.hora_inicio} - {c.hora_fin}</td>
                      <td className="p-3">{c.cliente} <span className="text-xs text-zinc-400">({c.telefono})</span></td>
                      <td className="p-3">{c.servicio} (${c.precio})</td>
                      <td className="p-3">{c.barbero}</td>
                      <td className="p-3">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          c.estado === "confirmada" ? "bg-sky-100 text-sky-800" :
                          c.estado === "completada" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
                        }`}>{c.estado}</span>
                      </td>
                      <td className="p-3 space-x-2">
                        {c.estado === "confirmada" && (
                          <>
                            <button onClick={async () => {
                              await apiFetch(`/citas/${c.id_cita}/estado?estado=completada`, { method: "PATCH" });
                              setAgenda(await apiFetch(filtroFechaAgenda ? `/agenda?fecha=${filtroFechaAgenda}` : "/agenda"));
                              notificar("Cita marcada como completada.");
                            }} className="rounded bg-emerald-600 px-2.5 py-1 text-xs text-white">Completar</button>
                            <button onClick={async () => {
                              await apiFetch(`/citas/${c.id_cita}/estado?estado=cancelada`, { method: "PATCH" });
                              setAgenda(await apiFetch(filtroFechaAgenda ? `/agenda?fecha=${filtroFechaAgenda}` : "/agenda"));
                              notificar("Cita cancelada.");
                            }} className="rounded bg-red-600 px-2.5 py-1 text-xs text-white">Cancelar</button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* VISTA ADMIN: CRUD 1 - SERVICIOS */}
        {vista === "crud-servicios" && (
          <div className="grid gap-6 lg:grid-cols-3">
            <form onSubmit={guardarServicio} className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200 space-y-4 h-fit">
              <h2 className="text-lg font-bold">{srvEditId ? "Editar Servicio" : "Nuevo Servicio"}</h2>
              <input placeholder="Nombre del servicio" required value={srvForm.nombre}
                onChange={(e) => setSrvForm({ ...srvForm, nombre: e.target.value })}
                className="w-full rounded border px-3 py-2 text-sm" />
              <textarea placeholder="Descripción" value={srvForm.descripcion}
                onChange={(e) => setSrvForm({ ...srvForm, descripcion: e.target.value })}
                className="w-full rounded border px-3 py-2 text-sm" />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-zinc-500">Precio (MXN)</label>
                  <input type="number" step="0.01" min="0" required value={srvForm.precio}
                    onChange={(e) => setSrvForm({ ...srvForm, precio: e.target.value })}
                    className="w-full rounded border px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-zinc-500">Duración (min)</label>
                  <input type="number" min="15" step="15" required value={srvForm.duracion_min}
                    onChange={(e) => setSrvForm({ ...srvForm, duracion_min: e.target.value })}
                    className="w-full rounded border px-3 py-2 text-sm" />
                </div>
              </div>
              <button type="submit" className="w-full rounded-lg bg-amber-600 py-2 text-sm font-semibold text-white">
                {srvEditId ? "Actualizar Servicio" : "Guardar Servicio"}
              </button>
              {srvEditId && (
                <button type="button" onClick={() => { setSrvEditId(null); setSrvForm({ nombre: "", descripcion: "", precio: "180", duracion_min: "30" }); }}
                  className="w-full text-xs text-zinc-500 underline">Cancelar edición</button>
              )}
            </form>

            <div className="lg:col-span-2 rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
              <h2 className="text-lg font-bold mb-4">Catálogo de Servicios (CRUD 1)</h2>
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-zinc-50 text-xs uppercase text-zinc-600">
                  <tr>
                    <th className="p-3">Nombre</th>
                    <th className="p-3">Precio</th>
                    <th className="p-3">Duración</th>
                    <th className="p-3">Estado</th>
                    <th className="p-3">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {servicios.map((s) => (
                    <tr key={s.id_servicio}>
                      <td className="p-3 font-medium">{s.nombre}</td>
                      <td className="p-3">${s.precio}</td>
                      <td className="p-3">{s.duracion_min} min</td>
                      <td className="p-3">
                        <span className={`rounded-full px-2 py-0.5 text-xs ${s.activo ? "bg-emerald-100 text-emerald-800" : "bg-zinc-200 text-zinc-600"}`}>
                          {s.activo ? "Activo" : "Inactivo"}
                        </span>
                      </td>
                      <td className="p-3 space-x-3 text-xs">
                        <button onClick={() => {
                          setSrvEditId(s.id_servicio);
                          setSrvForm({ nombre: s.nombre, descripcion: s.descripcion || "", precio: String(s.precio), duracion_min: String(s.duracion_min) });
                        }} className="text-amber-700 font-medium hover:underline">Editar</button>
                        <button onClick={() => toggleServicio(s.id_servicio)} className="text-zinc-600 hover:underline">
                          {s.activo ? "Desactivar" : "Activar"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* VISTA ADMIN: CRUD 2 - BARBEROS Y DESCANSOS */}
        {vista === "crud-barberos" && (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-2">
              <form onSubmit={crearBarbero} className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200 space-y-3">
                <h2 className="text-lg font-bold">Alta de Barbero (CRUD 2)</h2>
                <div className="grid grid-cols-2 gap-3">
                  <input placeholder="Nombre" required value={barbForm.nombre} onChange={(e) => setBarbForm({ ...barbForm, nombre: e.target.value })} className="rounded border px-3 py-2 text-sm" />
                  <input placeholder="Apellidos" required value={barbForm.apellidos} onChange={(e) => setBarbForm({ ...barbForm, apellidos: e.target.value })} className="rounded border px-3 py-2 text-sm" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input type="email" placeholder="Correo" required value={barbForm.correo} onChange={(e) => setBarbForm({ ...barbForm, correo: e.target.value })} className="rounded border px-3 py-2 text-sm" />
                  <input placeholder="Teléfono" required value={barbForm.telefono} onChange={(e) => setBarbForm({ ...barbForm, telefono: e.target.value })} className="rounded border px-3 py-2 text-sm" />
                </div>
                <input type="password" autoComplete="new-password" minLength={6} maxLength={128} required placeholder="Contraseña para el barbero" value={barbForm.password}
                  onChange={(e) => setBarbForm({ ...barbForm, password: e.target.value })} className="w-full rounded border px-3 py-2 text-sm" />
                <fieldset className="space-y-1">
                  <legend className="text-sm font-semibold">Servicios que realiza</legend>
                  {servicios.map((s) => (
                    <label key={s.id_servicio} className="flex gap-2 items-center text-sm">
                      <input type="checkbox" checked={barbForm.servicios_ids.includes(s.id_servicio)}
                        onChange={(e) => setBarbForm({ ...barbForm, servicios_ids: e.target.checked
                          ? [...barbForm.servicios_ids, s.id_servicio] : barbForm.servicios_ids.filter((id) => id !== s.id_servicio) })} />
                      {s.nombre}
                    </label>
                  ))}
                </fieldset>
                <input placeholder="Especialidad" required value={barbForm.especialidad} onChange={(e) => setBarbForm({ ...barbForm, especialidad: e.target.value })} className="w-full rounded border px-3 py-2 text-sm" />
                <input placeholder="Biografía breve" value={barbForm.biografia} onChange={(e) => setBarbForm({ ...barbForm, biografia: e.target.value })} className="w-full rounded border px-3 py-2 text-sm" />
                <button type="submit" className="w-full rounded-lg bg-amber-600 py-2 text-sm font-semibold text-white">Registrar Barbero</button>
              </form>

              <form onSubmit={(e) => registrarDescanso(e, false)} className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200 space-y-3 h-fit">
                <h2 className="text-lg font-bold">Registrar Día de Descanso (Regla RN-07)</h2>
                <select value={descansoForm.id_barbero} onChange={(e) => setDescansoForm({ ...descansoForm, id_barbero: Number(e.target.value) })}
                  className="w-full rounded border px-3 py-2 text-sm">
                  {barberos.map((b) => <option key={b.id_barbero} value={b.id_barbero}>{b.nombre_completo}</option>)}
                </select>
                <input type="date" required value={descansoForm.fecha} onChange={(e) => setDescansoForm({ ...descansoForm, fecha: e.target.value })}
                  className="w-full rounded border px-3 py-2 text-sm" />
                <input placeholder="Motivo (Vacaciones, Permiso, etc.)" value={descansoForm.motivo}
                  onChange={(e) => setDescansoForm({ ...descansoForm, motivo: e.target.value })} className="w-full rounded border px-3 py-2 text-sm" />
                <button type="submit" className="w-full rounded-lg bg-zinc-900 py-2 text-sm font-semibold text-white">Guardar Descanso</button>
              </form>
            </div>

            <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
              <h2 className="text-lg font-bold mb-4">Plantilla de Barberos</h2>
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-zinc-50 text-xs uppercase text-zinc-600">
                  <tr>
                    <th className="p-3">Barbero</th>
                    <th className="p-3">Correo</th>
                    <th className="p-3">Especialidad</th>
                    <th className="p-3">Estado</th>
                    <th className="p-3">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {barberos.map((b) => (
                    <tr key={b.id_barbero}>
                      <td className="p-3 font-medium">{b.nombre_completo}</td>
                      <td className="p-3">{b.correo}</td>
                      <td className="p-3">{b.especialidad}</td>
                      <td className="p-3">{b.activo ? "Activo" : "Inactivo"}</td>
                      <td className="p-3">
                        <button onClick={async () => {
                          await apiFetch(`/admin/barberos/${b.id_barbero}/estado`, { method: "PATCH" });
                          setBarberos(await apiFetch("/admin/barberos"));
                        }} className="text-xs text-amber-700 hover:underline">
                          {b.activo ? "Desactivar" : "Reactivar"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* VISTA ADMIN: ROLES Y USUARIOS */}
        {vista === "usuarios" && (
          <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
            <h2 className="text-xl font-bold mb-4">Control de Roles y Usuarios (RBAC)</h2>
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-zinc-50 text-xs uppercase text-zinc-600">
                <tr>
                  <th className="p-3">ID</th>
                  <th className="p-3">Nombre</th>
                  <th className="p-3">Correo</th>
                  <th className="p-3">Rol</th>
                  <th className="p-3">Estado</th>
                  <th className="p-3">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {usuarios.map((u) => (
                  <tr key={u.id_usuario}>
                    <td className="p-3">{u.id_usuario}</td>
                    <td className="p-3 font-medium">{u.nombre}</td>
                    <td className="p-3">{u.correo}</td>
                    <td className="p-3 uppercase text-xs font-bold">{u.rol}</td>
                    <td className="p-3">{u.activo ? "Habilitado" : "Bloqueado"}</td>
                    <td className="p-3">
                      <button onClick={async () => {
                        try {
                          await apiFetch(`/admin/usuarios/${u.id_usuario}/estado`, { method: "PATCH" });
                          setUsuarios(await apiFetch("/admin/usuarios"));
                        } catch (err: any) { notificar(err.message, "err"); }
                      }} className="text-xs text-amber-700 hover:underline">
                        {u.activo ? "Desactivar" : "Activar"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* VISTA ADMIN: REPORTE FINANCIERO Y OPERATIVO */}
        {vista === "reportes" && reporte && (
          <div className="space-y-6">
            <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200 flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-wrap gap-4">
                <div>
                  <label className="block text-xs text-zinc-500">Desde</label>
                  <input type="date" value={repInicio} onChange={(e) => setRepInicio(e.target.value)} className="rounded border px-3 py-1.5 text-sm" />
                </div>
                <div>
                  <label className="block text-xs text-zinc-500">Hasta</label>
                  <input type="date" value={repFin} onChange={(e) => setRepFin(e.target.value)} className="rounded border px-3 py-1.5 text-sm" />
                </div>
                <div>
                  <label className="block text-xs text-zinc-500">Barbero</label>
                  <select value={repBarbero} onChange={(e) => setRepBarbero(e.target.value)} className="rounded border px-3 py-1.5 text-sm">
                    <option value="">Todos los barberos</option>
                    {barberos.map((b) => <option key={b.id_barbero} value={b.id_barbero}>{b.nombre_completo}</option>)}
                  </select>
                </div>
              </div>
              <button onClick={exportarCSV} className="rounded-lg bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-sm font-semibold text-white">
                Exportar Reporte CSV
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              <div className="rounded-xl bg-white p-5 border shadow-sm">
                <div className="text-xs text-zinc-500">Total Citas</div>
                <div className="text-2xl font-bold mt-1">{reporte.totales.total}</div>
              </div>
              <div className="rounded-xl bg-white p-5 border shadow-sm">
                <div className="text-xs text-zinc-500">Completadas</div>
                <div className="text-2xl font-bold text-emerald-700 mt-1">{reporte.totales.completadas}</div>
              </div>
              <div className="rounded-xl bg-white p-5 border shadow-sm">
                <div className="text-xs text-zinc-500">Canceladas</div>
                <div className="text-2xl font-bold text-red-600 mt-1">{reporte.totales.canceladas}</div>
              </div>
              <div className="rounded-xl bg-white p-5 border shadow-sm">
                <div className="text-xs text-zinc-500">Ingresos Generados</div>
                <div className="text-2xl font-bold text-amber-700 mt-1">${reporte.totales.ingresos.toFixed(2)}</div>
              </div>
            </div>

            <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
              <h2 className="text-lg font-bold mb-4">Desglose de Productividad e Ingresos por Barbero</h2>
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-zinc-50 text-xs uppercase text-zinc-600">
                  <tr>
                    <th className="p-3">Barbero</th>
                    <th className="p-3">Total Citas</th>
                    <th className="p-3">Completadas</th>
                    <th className="p-3">Programadas</th>
                    <th className="p-3">Canceladas</th>
                    <th className="p-3">Ingresos Totales</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {reporte.por_barbero.map((b: any) => (
                    <tr key={b.id_barbero}>
                      <td className="p-3 font-medium">{b.barbero}</td>
                      <td className="p-3">{b.total}</td>
                      <td className="p-3 text-emerald-700 font-semibold">{b.completadas}</td>
                      <td className="p-3">{b.programadas}</td>
                      <td className="p-3 text-red-600">{b.canceladas}</td>
                      <td className="p-3 font-bold text-amber-800">${b.ingresos.toFixed(2)} MXN</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
