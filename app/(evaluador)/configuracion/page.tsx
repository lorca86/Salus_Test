"use client";

import { useState } from "react";
import { doc, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { CATALOGO, BAREMOS_EJEMPLO } from "@/lib/seedData";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/lib/useAuth";
import { crearOActualizarPerfil } from "@/lib/auth";
import { esPinValido, hashPin } from "@/lib/pin";
import { bloquearKiosco, configurarEvaluadorKiosco } from "@/lib/kiosk";
import { nanoid } from "nanoid";

export default function ConfiguracionPage() {
  const { usuario, perfil } = useAuth();
  const [pin, setPin] = useState("");
  const [confirmarPin, setConfirmarPin] = useState("");
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [esError, setEsError] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [pinGuardadoEnSesion, setPinGuardadoEnSesion] = useState(false);
  const [avisoTablet, setAvisoTablet] = useState<string | null>(null);
  const [sincronizandoCatalogo, setSincronizandoCatalogo] = useState(false);
  const [mensajeCatalogo, setMensajeCatalogo] = useState<string | null>(null);

  const tienePin = Boolean(perfil?.pinSeguridad && perfil?.pinSalt) || pinGuardadoEnSesion;

  async function sincronizarCatalogo() {
    if (!usuario) return;
    setSincronizandoCatalogo(true);
    setMensajeCatalogo(null);
    try {
      const batch = writeBatch(db);
      for (const test of CATALOGO) {
        batch.set(doc(db, "tests", test.id), test);
      }
      for (const tabla of BAREMOS_EJEMPLO) {
        batch.set(doc(db, "normative_tables", tabla.id), tabla);
      }
      await batch.commit();
      setMensajeCatalogo(
        `Catálogo actualizado correctamente (${CATALOGO.length} pruebas disponibles).`
      );
    } catch (err) {
      console.error("Error al sincronizar catálogo:", err);
      setMensajeCatalogo("No se pudo actualizar el catálogo. Verifique su conexión y permisos.");
    } finally {
      setSincronizandoCatalogo(false);
    }
  }

  async function guardarPin(e: React.FormEvent) {
    e.preventDefault();
    if (!usuario) return;
    setEsError(false);
    if (!esPinValido(pin)) {
      setEsError(true);
      setMensaje("El PIN debe tener exactamente 4 dígitos.");
      return;
    }
    if (pin !== confirmarPin) {
      setEsError(true);
      setMensaje("Los PIN no coinciden.");
      return;
    }
    setGuardando(true);
    try {
      const salt = nanoid(16);
      const hash = await hashPin(pin, salt);
      const perfilBase = perfil ?? {
        uid: usuario.uid,
        email: usuario.email ?? "",
        nombre: usuario.displayName ?? usuario.email ?? "Evaluador",
        rol: "evaluador" as const,
        pinSeguridad: "",
        pinSalt: "",
        creadoEn: new Date().toISOString(),
      };
      await crearOActualizarPerfil({ ...perfilBase, pinSalt: salt, pinSeguridad: hash });
      setPinGuardadoEnSesion(true);
      setAvisoTablet(null);
      setMensaje("PIN de seguridad actualizado correctamente.");
      setPin("");
      setConfirmarPin("");
    } catch (err) {
      console.error("Error al guardar PIN:", err);
      setEsError(true);
      setMensaje("No se pudo guardar el PIN. Verifique su conexión y permisos de Firestore.");
    } finally {
      setGuardando(false);
    }
  }

  function configurarEstaTablet() {
    if (!usuario) return;
    if (!tienePin) {
      setAvisoTablet("Primero configure y guarde un PIN de 4 dígitos para poder desbloquear la tablet.");
      return;
    }
    configurarEvaluadorKiosco(usuario.uid);
    bloquearKiosco();
    window.location.href = "/kiosko/";
  }

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <h1 className="text-2xl font-semibold text-clinical-slate-800">Configuración</h1>

      <Card>
        <h2 className="mb-1 text-lg font-semibold text-clinical-slate-800">PIN de seguridad del Modo Kiosco</h2>
        <p className="mb-4 text-sm text-clinical-slate-500">
          Este PIN se solicita para desbloquear la tablet después de cada evaluación.
        </p>
        <form onSubmit={guardarPin} className="space-y-3">
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            placeholder="Nuevo PIN (4 dígitos)"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            className="w-full rounded-lg border border-clinical-slate-200 px-3 py-2 text-sm"
          />
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            placeholder="Confirmar PIN"
            value={confirmarPin}
            onChange={(e) => setConfirmarPin(e.target.value.replace(/\D/g, ""))}
            className="w-full rounded-lg border border-clinical-slate-200 px-3 py-2 text-sm"
          />
          {mensaje && (
            <p className={`text-sm ${esError ? "text-red-600" : "text-clinical-slate-600"}`}>
              {mensaje}
            </p>
          )}
          <Button type="submit" disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar PIN"}
          </Button>
        </form>
      </Card>

      <Card>
        <h2 className="mb-1 text-lg font-semibold text-clinical-slate-800">Modo Tablet / Consultorio</h2>
        <p className="mb-4 text-sm text-clinical-slate-500">
          Configure este dispositivo como tablet de consultorio vinculada a su cuenta y PIN.
        </p>
        {!tienePin && (
          <p className="mb-3 text-xs text-amber-700">
            Aún no has configurado un PIN. Guarda un PIN arriba antes de activar el Modo Tablet.
          </p>
        )}
        {avisoTablet && <p className="mb-3 text-sm text-red-600">{avisoTablet}</p>}
        <Button variant="secondary" disabled={!tienePin} onClick={configurarEstaTablet}>
          Configurar esta tablet
        </Button>
      </Card>

      <Card>
        <h2 className="mb-1 text-lg font-semibold text-clinical-slate-800">Catálogo de pruebas</h2>
        <p className="mb-4 text-sm text-clinical-slate-500">
          Sincroniza las pruebas del sistema (incluyendo las nuevas escalas de TDAH) con tu base de datos.
        </p>
        {mensajeCatalogo && (
          <p className="mb-3 text-sm text-clinical-slate-700">{mensajeCatalogo}</p>
        )}
        <Button
          variant="secondary"
          disabled={sincronizandoCatalogo}
          onClick={() => void sincronizarCatalogo()}
        >
          {sincronizandoCatalogo ? "Actualizando…" : "Actualizar catálogo de pruebas"}
        </Button>
      </Card>
    </div>
  );
}
