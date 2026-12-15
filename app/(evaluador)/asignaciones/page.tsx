"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/lib/useAuth";
import { listarPacientes } from "@/lib/patients";
import { listarCatalogo } from "@/lib/catalog";
import { crearAsignacion, eliminarAsignacion } from "@/lib/assessments";
import { construirEnlaceRemoto } from "@/lib/tokens";
import type { Assessment, ModalidadAplicacion, Patient, TestDefinition } from "@/lib/types";
import { Copy, Check, Trash2 } from "lucide-react";

function AsignacionesContenido() {
  const { usuario } = useAuth();
  const params = useSearchParams();
  const patientIdInicial = params.get("patientId") ?? "";

  const [pacientes, setPacientes] = useState<Patient[]>([]);
  const [catalogo, setCatalogo] = useState<TestDefinition[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);

  const [patientId, setPatientId] = useState(patientIdInicial);
  const [testId, setTestId] = useState("");
  const [modalidad, setModalidad] = useState<ModalidadAplicacion>("remoto");
  const [enlaceGenerado, setEnlaceGenerado] = useState<{ id: string; url: string; pin?: string } | null>(
    null
  );
  const [copiado, setCopiado] = useState(false);
  const [creando, setCreando] = useState(false);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!usuario) return;
    listarCatalogo()
      .then((c) => {
        setCatalogo(c);
        setTestId((prev) => prev || c[0]?.id || "");
      })
      .catch((err) => {
        console.error("Error al cargar catálogo:", err);
        setError("No se pudo cargar el catálogo de pruebas.");
      });
    listarPacientes(usuario.uid)
      .then(setPacientes)
      .catch((err) => {
        console.error("Error al cargar pacientes:", err);
        setError("No se pudo cargar la lista de pacientes.");
      });
    void cargarAssessments(usuario.uid);
  }, [usuario]);

  async function cargarAssessments(evaluadorId: string) {
    try {
      const snap = await getDocs(query(collection(db, "assessments"), where("evaluadorId", "==", evaluadorId)));
      setAssessments(
        snap.docs
          .map((d) => d.data() as Assessment)
          .sort((a, b) => (b.creadoEn ?? "").localeCompare(a.creadoEn ?? ""))
      );
    } catch (err) {
      console.error("Error al cargar evaluaciones:", err);
      setError("No se pudieron cargar las evaluaciones.");
    }
  }

  const testSeleccionado = catalogo.find((t) => t.id === testId);
  const pacienteSeleccionado = pacientes.find((p) => p.id === patientId);

  async function eliminar(assessmentId: string) {
    if (!window.confirm("¿Eliminar esta evaluación y su resultado? Esta acción no se puede deshacer.")) {
      return;
    }
    setEliminandoId(assessmentId);
    setError(null);
    try {
      await eliminarAsignacion(assessmentId);
      setAssessments((prev) => prev.filter((a) => a.id !== assessmentId));
    } catch (err) {
      console.error("Error al eliminar evaluación:", err);
      setError("No se pudo eliminar la evaluación.");
    } finally {
      setEliminandoId(null);
    }
  }

  async function asignar() {
    if (!usuario || !pacienteSeleccionado || !testSeleccionado) return;
    setCreando(true);
    setEnlaceGenerado(null);
    setError(null);
    try {
      if (testSeleccionado.tipo === "observacion") {
        const assessment = await crearAsignacion({
          testId: testSeleccionado.id,
          patientId: pacienteSeleccionado.id,
          evaluadorId: usuario.uid,
          modalidad: "presencial",
          paciente: pacienteSeleccionado,
        });
        window.location.href = `/observacion/?id=${assessment.id}`;
        return;
      }
      const assessment = await crearAsignacion({
        testId: testSeleccionado.id,
        patientId: pacienteSeleccionado.id,
        evaluadorId: usuario.uid,
        modalidad,
        paciente: pacienteSeleccionado,
      });
      if (modalidad === "remoto") {
        setEnlaceGenerado({
          id: assessment.id,
          url: construirEnlaceRemoto(window.location.origin, assessment.id),
          pin: assessment.pinAcceso,
        });
      } else {
        setEnlaceGenerado({ id: assessment.id, url: `${window.location.origin}/kiosko/prueba/?id=${assessment.id}` });
      }
      await cargarAssessments(usuario.uid);
    } catch (err) {
      console.error("Error al crear asignación:", err);
      setError("No se pudo crear la asignación. Verifique su conexión e intente de nuevo.");
    } finally {
      setCreando(false);
    }
  }

  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold text-clinical-slate-800">Evaluaciones</h1>
      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

      <Card className="mb-6">
        <h2 className="mb-4 text-lg font-semibold text-clinical-slate-800">Nueva asignación</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-clinical-slate-700">Paciente</label>
            <select
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              className="w-full rounded-lg border border-clinical-slate-200 px-3 py-2 text-sm"
            >
              <option value="">Seleccione…</option>
              {pacientes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombreCompleto}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-clinical-slate-700">Prueba</label>
            <select
              value={testId}
              onChange={(e) => setTestId(e.target.value)}
              className="w-full rounded-lg border border-clinical-slate-200 px-3 py-2 text-sm"
            >
              {catalogo.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre} {t.tipo === "observacion" ? "(observación clínica)" : ""}
                </option>
              ))}
            </select>
          </div>
          {testSeleccionado?.tipo === "autoinforme" && (
            <div>
              <label className="mb-1 block text-sm font-medium text-clinical-slate-700">Modalidad</label>
              <select
                value={modalidad}
                onChange={(e) => setModalidad(e.target.value as ModalidadAplicacion)}
                className="w-full rounded-lg border border-clinical-slate-200 px-3 py-2 text-sm"
              >
                <option value="remoto">Responder a distancia (enlace único)</option>
                <option value="tablet">Modo Tablet / Consultorio</option>
              </select>
            </div>
          )}
        </div>
        <Button
          className="mt-4"
          disabled={!pacienteSeleccionado || !testSeleccionado || creando}
          onClick={() => void asignar()}
        >
          {creando
            ? "Creando…"
            : testSeleccionado?.tipo === "observacion"
              ? "Iniciar registro clínico"
              : "Crear asignación"}
        </Button>

        {enlaceGenerado && (
          <div className="mt-4 space-y-2">
            <div className="flex items-center gap-2 rounded-lg bg-clinical-slate-50 p-3 text-sm">
              <span className="flex-1 truncate text-clinical-slate-600">{enlaceGenerado.url}</span>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(enlaceGenerado.url);
                  setCopiado(true);
                  setTimeout(() => setCopiado(false), 1500);
                }}
                className="rounded-md p-1.5 text-clinical-blue-600 hover:bg-clinical-blue-50"
              >
                {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
            {enlaceGenerado.pin && (
              <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                PIN de acceso: <span className="font-mono text-base font-semibold">{enlaceGenerado.pin}</span>
                <p className="mt-1 text-xs text-amber-700">
                  Entrégalo por un canal distinto al enlace (p. ej. por teléfono). Lo pedirá antes de mostrar la
                  prueba.
                </p>
              </div>
            )}
          </div>
        )}
      </Card>

      <h2 className="mb-3 text-lg font-semibold text-clinical-slate-800">Todas las evaluaciones</h2>
      <div className="space-y-2">
        {assessments.map((a) => {
          const nombreTest = catalogo.find((t) => t.id === a.testId)?.nombre ?? a.testId;
          const nombrePaciente = pacientes.find((p) => p.id === a.patientId)?.nombreCompleto;
          return (
            <Card key={a.id} className="flex items-center justify-between gap-3">
              <div>
                <p className="font-medium text-clinical-slate-800">{nombreTest}</p>
                <p className="text-sm text-clinical-slate-500">
                  {nombrePaciente ? `${nombrePaciente} · ` : ""}
                  {a.modalidad} · {a.estado}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {a.estado === "completado" && (
                  <a href={`/asignaciones/reporte/?id=${a.id}`} className="text-sm font-medium text-clinical-blue-600">
                    Ver reporte →
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => void eliminar(a.id)}
                  disabled={eliminandoId === a.id}
                  title="Eliminar evaluación"
                  className="rounded-md p-1.5 text-clinical-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </Card>
          );
        })}
        {assessments.length === 0 && <p className="text-clinical-slate-400">Sin evaluaciones aún.</p>}
      </div>
    </div>
  );
}

export default function AsignacionesPage() {
  return (
    <Suspense fallback={null}>
      <AsignacionesContenido />
    </Suspense>
  );
}
